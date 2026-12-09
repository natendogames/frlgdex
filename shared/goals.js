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
// One team member at one place: the goal to reach here before moving on
function goalFor(m, locId, T, stage) {
  const here = stageOf(locId);
  const places = state.index.map(l => l.id).filter(id => stageOf(id) >= here && stageOf(id) <= stage && !GRIND_NO_BATTLE.has(id));
  const out = { m, T, goal: m.level, secs: 0, later: null, why: '' };
  if (m.level >= T) return { ...out, why: 'ready' };
  let g = m.level, secs = 0;
  for (let L = m.level; L < T; L++) {
    const a = m.level + GOAL_STEP * Math.floor((L - m.level) / GOAL_STEP);
    const mine = goalRate(m, locId, stage, a);
    if (!mine) { out.why = g === m.level ? 'none' : 'stop'; break; }
    let later = 0;
    for (const p of places) if (p !== locId) later = Math.max(later, goalRate(m, p, stage, a));
    if (later && mine * GOAL_MARGIN < later) { out.why = 'later'; break; }
    const need = (gr => expAt(gr, L + 1) - expAt(gr, L))(mon(m.dex).growth);
    secs += need / mine * 3600; g = L + 1;
  }
  out.goal = g; out.secs = secs;
  if (g >= T) out.why = 'here';
  else {
    const segs = goalPath(m.level === g ? m : { ...m, level: g }, T, places.filter(p => p !== locId), stage);
    out.rest = segs.filter(s => s.p);
    out.restSecs = segs.reduce((a, s) => a + s.secs, 0);
    out.stuck = segs.some(s => !s.p);
  }
  return out;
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
  return { tg, G, stage, rows: members.map(m => goalFor(m, locId, G.T, stage)) };
}
const goalTime = s => s < 90 ? 'a minute or two' : s < 5400 ? `about ${Math.max(5, Math.round(s / 300) * 5)} minutes` : `about ${(s / 3600).toFixed(1)} hours`;
const goalName = id => esc(state.locations[id]?.name || id);
function goalRowHtml(r, locId) {
  const nm = `<a href="#/mon/${r.m.dex}"><b>${esc(mon(r.m.dex).name)}</b></a>`, from = `Lv ${r.m.level}`;
  let line;
  if (r.why === 'ready') line = `${from}: already at the goal.`;
  else if (r.why === 'none') line = `${from}: nothing here is worth training it on yet.`;
  else if (r.goal <= r.m.level) line = `${from} → leave at Lv ${r.m.level}: a later place levels it faster.`;
  else line = `${from} → <b>Lv ${r.goal}</b> before you leave (${goalTime(r.secs)}).`;
  let more = '';
  if (r.rest && r.rest.length) more = ` Then ${r.rest.map(s => `Lv ${s.from}→${s.to} ${s.to - s.from > 1 ? '' : ''}at <a href="#/loc/${s.p}">${goalName(s.p)}</a>`).join(', ')} (${goalTime(r.restSecs)}).`;
  else if (r.stuck && r.why !== 'none') more = ' Nothing it beats gets it further before this battle: train it with the Exp. Share or on trainers.';
  return `<div class="sub">${nm} ${line}${more}</div>`;
}
function goalCard(locId) {
  let g;
  try { g = goalsAt(locId); } catch (e) { return ''; }
  if (!g) return '';
  const { tg, G, rows } = g, t = tg.t;
  const todo = rows.filter(r => r.why !== 'ready').length;
  return `<div class="card goalcard" data-toc="Level goals"><b>Level goals before you leave</b>
    <p class="note">For ${esc(t.class === 'Leader' ? 'Gym Leader' : t.class)} ${esc(t.name)} (top Pokémon Lv ${G.ace}), aim for about <b>Lv ${G.T}</b> on your team${G.capped ? " (kept to Seaglass's level cap)" : ''}.
    ${todo ? 'Each Pokémon trains where it gains levels fastest, and these goals share the climb across the places ahead so you do not over-train early.' : 'Your team is at the goal already.'}</p>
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
