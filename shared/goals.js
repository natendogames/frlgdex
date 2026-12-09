'use strict';
// ---------- Level goals before you leave a place ----------
// For the next big battle (Gym Leader, Elite Four, Champion) you haven't won, work out the level your Battle plan team
// should reach (the same rough "aim for about Lv N" idea as the Next battle card), then split that climb across the
// places you can still train in before the battle, so you don't over-grind early. For each team member:
//  - how many levels it is short of the goal now (its level is the auto level, or what you typed)
//  - EXP it needs for each level (its growth rate), and EXP per hour at each place ahead (grind.js: wild Pokémon level,
//    base EXP, matchups, time to find and beat them), re-run at the level it will have by then
//  - stay while this place is about as quick as the best place still ahead, and leave when a later place would level it
//    clearly faster. The goal here is that level; the rest of the climb is listed place by place.
// Nothing here is saved: it is all worked out from the team, the ticks and the story point. A rough plan, not exact.
// Trainer battles on the way add EXP that is not counted. Seaglass's soft level cap limits the goal.
const GOAL_MARGIN = 1.35;   // stay here while a level costs at most this many times what the best later place would
const GOAL_STEP = 3;        // EXP per hour is measured every few levels, not at each one (it changes slowly)
const goalCache = new Map();
function goalRate(m, locId, stage, L) {
  const k = `${m.dex}|${L}|${locId}|${stage}|${(m.moves || []).join(',')}`;
  if (!goalCache.has(k)) {
    if (goalCache.size > 4000) goalCache.clear();
    const lm = { ...m, level: L, me: battler(m.dex, L, PLAYER_IV, (m.moves || []).length ? m.moves : bestMoves(m.dex, L)) };
    const r = grindRouteFor(lm, locId, stage, []);
    goalCache.set(k, r && r.good.length && r.rank > 0 ? r.rank : 0);
  }
  return goalCache.get(k);
}
// The level the team should have for this battle: the Next battle card's target, kept to Seaglass's soft cap
function goalLevel(tg, team) {
  const party = tg.t.party || (typeof hvParty === 'function' ? hvParty(tg.t) : null) || Object.values(tg.t.byStarter || {})[0] || [];
  if (!party.length || !team.length) return null;
  const o = battleOutlook(party, team);
  let T = o.target !== null ? Math.max(o.target, Math.min(o.ace, o.target + 2)) : o.ace + 3;
  const capped = typeof SOFT_LEVEL_CAP !== 'undefined' && SOFT_LEVEL_CAP && T > tg.base;
  if (capped) T = tg.base;
  return { T, ace: o.ace, verdict: o.verdict, capped };
}
// Levels L..T-1 as place by place segments. You only walk forward through the story, so each segment is at the same place
// as the one before or a later one, and you stay put unless the next place is clearly faster (no hopping back and forth).
function goalPath(m, T, places, stage) {
  const segs = [], order = new Map(places.map((p, i) => [p, i]));
  let at = -1;   // index in places of where you are
  for (let L = m.level; L < T; L++) {
    const a = m.level + GOAL_STEP * Math.floor((L - m.level) / GOAL_STEP);
    const rate = p => goalRate(m, p, stage, a);
    let best = null;
    for (let i = Math.max(at, 0); i < places.length; i++) { const r = rate(places[i]); if (r > 0 && (!best || r > best.r)) best = { p: places[i], i, r }; }
    const here = at >= 0 ? rate(places[at]) : 0;
    if (best && here > 0 && best.r < here * GOAL_MARGIN) best = { p: places[at], i: at, r: here };
    const need = (g => expAt(g, L + 1) - expAt(g, L))(mon(m.dex).growth);
    const secs = best ? need / best.r * 3600 : 0;
    if (best) at = best.i;
    const last = segs[segs.length - 1];
    if (last && last.p === (best && best.p)) { last.to = L + 1; last.secs += secs; }
    else segs.push({ p: best && best.p, from: L, to: L + 1, secs });
  }
  return segs;
}
// One team member at one place. The plan is its best EXP-per-hour route over everything between the last big battle and
// this one (places behind you included, the same plan the Team plan page shows). It is told to level here only where this
// place is a stop on that route; otherwise it is told where its best route is.
function goalFor(m, locId, T, stage, prevStage = 0) {
  const out = { m, T, goal: m.level, secs: 0, why: '', best: [], bestSecs: 0 };
  if (m.level >= T) return { ...out, why: 'ready' };
  const all = state.index.map(l => l.id).filter(id => stageOf(id) >= prevStage && stageOf(id) <= stage && !GRIND_NO_BATTLE.has(id));
  const bp = goalPath(m, T, all, stage);
  out.best = bp.filter(x => x.p); out.bestSecs = bp.reduce((a, x) => a + x.secs, 0); out.stuck = bp.some(x => !x.p);
  if (!out.best.length) return { ...out, why: 'none' };
  const i = out.best.findIndex(x => x.p === locId);
  if (i < 0) return { ...out, why: 'elsewhere', rest: out.best, restSecs: out.bestSecs };
  const seg = out.best[i];
  out.goal = seg.to; out.secs = seg.secs;
  out.before = out.best.slice(0, i);   // levels it should already have got elsewhere on the way here
  out.rest = out.best.slice(i + 1); out.restSecs = out.rest.reduce((x, y) => x + y.secs, 0);
  out.why = out.rest.length || out.stuck ? 'later' : 'here';
  return out;
}
// The story point of the big battle before this one (0 for the first)
function goalPrevStage(t) {
  const here = battleStage(t, t.location);
  let p = 0;
  for (const x of state.trainers || []) if (GRIND_BIG.includes(x.class) && x !== t) { const st = battleStage(x, x.location); if (st < here && st > p) p = st; }
  return p;
}
// All of it for a place: { tg, G, rows } or null when there's no big battle ahead or no team
function goalsAt(locId) {
  const tg = grindTarget(locId);
  if (!tg || GRIND_NO_BATTLE.has(locId)) return null;
  const members = grindMembers(tg.t);
  if (!members.length) return null;
  const G = goalLevel(tg, members.map(m => m.dex));
  if (!G) return null;
  const stage = Math.max(stageOf(locId), battleStage(tg.t, tg.t.location)  /* a plan: counts places you haven't reached yet */);
  return { tg, G, stage, rows: members.map(m => goalFor(m, locId, G.T, stage, goalPrevStage(tg.t))) };
}
const goalTime = s => s < 90 ? 'a minute or two' : s < 5400 ? `about ${Math.max(5, Math.round(s / 300) * 5)} minutes` : `about ${(s / 3600).toFixed(1)} hours`;
const goalName = id => esc(state.locations[id]?.name || id);
function goalRowHtml(r, locId) {
  const nm = `<a href="#/mon/${r.m.dex}"><b>${esc(mon(r.m.dex).name)}</b></a>`, from = `Lv ${r.m.level}`;
  const seg = x => `Lv ${x.from}→${x.to} at <a href="#/loc/${x.p}">${goalName(x.p)}</a>${stageOf(x.p) < stageOf(locId) ? ' (behind you)' : ''}`;
  let line;
  if (r.why === 'ready') line = `${from}: already at the goal.`;
  else if (r.why === 'none') line = `${from}: nothing it can beat gets it further before this battle: train it with the Exp. Share or on trainers.`;
  else if (r.why === 'elsewhere') line = `${from}: don't train it here, this isn't its best place. Best EXP an hour: ${r.best.map(seg).join(', ')} (${goalTime(r.bestSecs)}).`;
  else {
    line = `${from} → <b>Lv ${r.goal}</b> before you leave (${goalTime(r.secs)}), the best EXP an hour for it.`;
    if (r.before && r.before.length) line = `${from}: first ${r.before.map(seg).join(', ')}, then ` + line.replace(`${from} → `, '');
    if (r.rest && r.rest.length) line += ` Then ${r.rest.map(seg).join(', ')} (${goalTime(r.restSecs)}).`;
    else if (r.stuck) line += ' Nothing it beats gets it further after that: train it with the Exp. Share or on trainers.';
  }
  return `<div class="sub">${nm} ${line}</div>`;
}
function goalCard(locId) {
  let g;
  try { g = goalsAt(locId); } catch (e) { return ''; }
  if (!g) return '';
  const { tg, G, rows } = g, t = tg.t;
  const todo = rows.filter(r => r.why !== 'ready').length;
  return `<div class="card goalcard" data-toc="Level goals"><b>Level goals before you leave</b>
    <p class="note">For ${esc(t.class === 'Leader' ? 'Gym Leader' : t.class)} ${esc(t.name)} (top Pokémon Lv ${G.ace}), aim for about <b>Lv ${G.T}</b> on your team${G.capped ? " (kept to Seaglass's level cap)" : ''}.
    ${todo ? 'A place is only recommended for a Pokémon when it is the best EXP-an-hour place for that Pokémon before this battle; otherwise the card says where its best place is.' : 'Your team is at the goal already.'}</p>
    ${rows.map(r => goalRowHtml(r, locId)).join('')}
    <p class="note">A rough plan from wild EXP per hour; trainer battles on the way add more. See <a href="#/tools/train">Training spots</a>.</p></div>`;
}

// ---------- Team plan: level goals for each lineup member before a battle ----------
// The Team plan's lineup says what level each Pokémon should be for a battle. Here is how to get there: from the level it
// had in the last lineup (or a couple of levels under, for a new member) to the plan's level, at the places that give it the
// most EXP an hour between the last battle and this one (same model as the cards on the place pages).
function planGoals(plan, i) {
  const leg = plan.legs[i], b = leg.battle, stage = battleStage(b, b.loc);
  const prevStage = i ? battleStage(plan.legs[i - 1].battle, plan.legs[i - 1].battle.loc) : 0;
  const places = state.index.map(l => l.id).filter(id => stageOf(id) >= prevStage && stageOf(id) <= stage && !GRIND_NO_BATTLE.has(id));
  return leg.team.map(t => {
    const prev = plan.legs.slice(0, i).reverse().map(l => l.team.find(x => x.dex === t.dex)).find(Boolean);
    const from = prev ? prev.level : Math.max(2, t.level - 2);
    const m = { dex: t.dex, level: from, moves: [] };
    if (from >= t.level) return { dex: t.dex, from, to: t.level, segs: [], secs: 0 };
    const segs = goalPath(m, t.level, places, stage);
    return { dex: t.dex, from, to: t.level, segs: segs.filter(s => s.p), secs: segs.reduce((a, s) => a + s.secs, 0), stuck: segs.some(s => !s.p) };
  });
}
function planGoalsHtml(plan, i) {
  let rows;
  try { rows = planGoals(plan, i); } catch (e) { return ''; }
  const todo = rows.filter(r => r.to > r.from);
  if (!todo.length) return '<p class="note">Level goals: your lineup is already at its levels from the last battle.</p>';
  return `<div class="note"><b>Level goals before this battle</b> (best EXP per hour for each Pokémon)</div>` + todo.map(r =>
    `<div class="sub"><b>${esc(mon(r.dex).name)}</b> Lv ${r.from} → <b>Lv ${r.to}</b>${r.segs.length ? `: ${r.segs.map(s => `Lv ${s.from}→${s.to} at <a href="#/loc/${s.p}">${goalName(s.p)}</a>`).join(', ')} (${goalTime(r.secs)})` : ': nothing it beats gets it there on wild Pokémon; use trainers or the Exp. Share'}${r.stuck && r.segs.length ? ' (the rest needs trainer battles)' : ''}.</div>`).join('');
}
