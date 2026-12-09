'use strict';
// Best wild Pokémon to train on (EXP grinding). On every location page, the one or two Pokémon you can find there on your
// first visit (or now, once the "come back later" ones open up) that give the most EXP per battle. EXP per wild battle
// uses the Gen 3 formula all three games share: floor(base EXP × level / 7), split between the Pokémon that took part.
// Each pick also says how often it shows up, which stats it trains (EVs), whether your Battle plan team knocks it out
// in one hit, and how far to train for the next Gym Leader. The same file is used by the FireRed/LeafGreen, Emerald and
// Seaglass apps; Seaglass also has the DexNav (search for one species directly) and soft level caps.
const GRIND_NO_BATTLE = new Set(['safari-zone']);  // Safari Zone battles are catch-only: you can't fight there
const GRIND_SKIP = new Set(['gift', 'trade', 'static', 'roaming', 'game-corner']);
// Seaglass's DexNav finds one species on demand in grass, caves and water
const grindSearchable = e => typeof METHOD_LABEL === 'object' && !!METHOD_LABEL.dexnav && /^(grass|surf|dexnav|dexnav-surf)$/.test(e.method);
const grindLevels = e => (e.levels || '').split('-').map(Number).filter(n => n > 0);
const grindExp = (dex, level) => Math.max(1, Math.floor((mon(dex).expYield || 0) * level / 7));
const grindEvText = dex => {
  const names = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'];
  const ev = mon(dex).ev || [];
  return ev.map((n, i) => n ? `${n} ${names[i]}` : '').filter(Boolean).join(', ');
};
// The best one or two from a list of encounters: one entry per Pokémon (its best method), most EXP first.
function grindPicks(encs, n = 2) {
  const best = new Map();
  for (const e of encs) {
    if (GRIND_SKIP.has(e.method) || LEGENDARY.has(e.dex) || !mon(e.dex)?.expYield) continue;
    // too rare to train on, unless the DexNav can search for it directly
    if (e.rate && parseFloat(e.rate) < 5 && !grindSearchable(e)) continue;
    const lv = grindLevels(e);
    if (!lv.length) continue;
    const lo = Math.min(...lv), hi = Math.max(...lv), avg = (lo + hi) / 2;
    const x = { e, lo, hi, exp: grindExp(e.dex, avg), rate: parseFloat(e.rate) || 0 };
    const old = best.get(e.dex);
    if (!old || x.exp > old.exp || (x.exp === old.exp && x.rate > old.rate)) best.set(e.dex, x);
  }
  return [...best.values()].sort((a, b) => b.exp - a.exp || b.rate - a.rate).slice(0, n);
}
// The next Gym Leader (or Elite Four / Champion) after this point of the story that you haven't beaten, to say how far to train
function grindTarget(locId) {
  const s = cur(), here = stageOf(locId);
  for (const t of state.trainers || []) {
    if (!['Leader', 'Elite Four', 'Champion'].includes(t.class) || s.checks[trainerKey(t.location, t)] || battleStage(t, t.location) < here - 2) continue; // a gym in the last town or two may still be ahead of you
    const party = t.party || (typeof hvParty === 'function' ? hvParty(t) : null) || Object.values(t.byStarter || {})[0] || [];
    if (party.length) return { t, ace: Math.max(...party.map(p => p.level)), base: Math.max(...party.map(p => p.baseLevel ?? p.level)) };
  }
  return null;
}
// Can your Battle plan team knock it out in one hit?
function grindKO(dex, level) {
  const team = cur().team || [];
  if (!team.length) return '';
  const foe = battler(dex, level, 0, defaultMoves(dex, level));
  let best = null;
  for (const n of team) {
    const d = duel(myBattler(n, level), foe);
    if (!best || d.myHits < best.myHits) best = d;
  }
  return best && best.myHits === 1 ? `Your ${esc(mon(best.me.dex).name)} knocks it out in one hit (${esc(best.mine.name)}).`
    : best && best.myHits !== Infinity ? `Your best is ${esc(mon(best.me.dex).name)}: ${hitsText(best.myHits)} with ${esc(best.mine.name)}.` : '';
}
function grindRow(x, members = [], target = null) {
  const e = x.e;
  const how = [METHOD_LABEL[e.method] || e.method, `Lv ${x.lo === x.hi ? x.lo : `${x.lo}-${x.hi}`}`, e.rate && `${esc(e.rate)} of encounters`].filter(Boolean).join(' · ');
  const tips = [`About ${x.exp} EXP a battle${x.lo !== x.hi ? ` (${grindExp(e.dex, x.lo)}-${grindExp(e.dex, x.hi)})` : ''}`, grindEvText(e.dex) && `trains ${grindEvText(e.dex)} EV${(mon(e.dex).ev || []).reduce((a, b) => a + b, 0) > 1 ? 's' : ''}`]
    .filter(Boolean).join(', ') + '.';
  const ko = members.length ? '' : grindKO(e.dex, x.hi);  // with a team to check, the good-for lines say it better
  const nav = grindSearchable(e) ? ' Use the DexNav to search for it directly.' : '';
  return `<div class="grind"><a href="#/mon/${e.dex}"><b>${esc(e.name)}</b></a> ${types(e.dex)}<div class="sub">${how}</div>
    <div class="sub">${tips}${nav}${ko ? ` ${ko}` : ''}</div>${grindFit(x, members, target)}</div>`;
}
// Which of your team should train on it, and which shouldn't (a bad type matchup, or it loses one-on-one)
function grindFit(x, members, target) {
  if (!members.length) return '';
  const who = members[0].from === 'plan' && target ? `Team plan team for ${esc(target.name)}: ` : '';
  const good = [], bad = [];
  for (const m of members) {
    const v = grindVs(m, x.e.dex, x.hi), name = esc(mon(m.dex).name);
    if (v.ok) good.push(name);
    else bad.push(`${name} (${v.bad ? esc(v.bad) : `it can't win one-on-one at Lv ${m.level}`})`);
  }
  return (good.length ? `<div class="sub">${who}good for ${good.join(', ')}.</div>` : '') + (bad.length ? `<div class="sub bad">${good.length ? '' : who}Not for ${bad.join('; ')}.</div>` : '');
}
// ---------- Route score: random encounters, not one pick ----------
// Wild battles are random, so a route is only as good as ALL of its encounters weighted by how often they show up
// (and Pokémon you can't pick the fight with, except Seaglass's DexNav). For one team member every slot of a route's
// encounter table (grass, Surf, or one rod: each is its own table) counts: a good matchup adds EXP per turn, a risky
// one counts for less, and one it can't beat or that has a super-effective move or type on it costs time and healing,
// so it subtracts. A route with several good matchups beats one with a single good matchup and a bunch of bad ones,
// and a route that already has the same good Pokémon (Rattata on Route 22) beats walking elsewhere for it.
// Time model (seconds), the same for every game: a wild battle has a fixed overhead (the "wild appeared" and "Go!"
// text, the EXP screen), each turn takes about as long, running takes a turn, and finding a battle takes
// 1 ÷ (chance per step) steps. The chance per step is the map's encounter rate (STEP_DIV in game-config.js turns the
// game's rate byte into a chance); fishing has no steps, so it gets a fixed wait.
const GRIND_SEC = { step: 0.2, overhead: 6, turn: 4, run: 4, dexnav: 14, swap: 4, rock: 8 };
// Fishing (pokefirered/pokeemerald field_player_avatar.c): every round of dots is a 50% "not even a nibble" check, and
// the Old Rod plays 1 round, the Good Rod 1-3 (10% chance of one more), the Super Rod 1-6 (30% chance of one more). So
// about 50% / 28% / 15% of casts land a Pokémon; a cast takes about 3 seconds plus 1.5 a round. Seconds per bite:
const GRIND_FISH = { 'old-rod': 9, 'good-rod': 19, 'super-rod': 38 };
const GRIND_DEFAULT_STEP = { grass: 20, surf: 4, 'rock-smash': 20 };
function grindFind(x) {
  if (GRIND_FISH[x.e.method]) return GRIND_FISH[x.e.method];
  if (/^dexnav/.test(x.e.method)) return GRIND_SEC.dexnav;
  const rate = x.step || GRIND_DEFAULT_STEP[x.e.method] || 10, div = typeof STEP_DIV === 'number' ? STEP_DIV : 100;
  // Rock Smash rolls the map's rate once per rock you smash (walk to it, "used Rock Smash!"), not once per step
  return (x.e.method === 'rock-smash' ? GRIND_SEC.rock : GRIND_SEC.step) / Math.min(1, rate / div);
}
function grindTables(encs) {
  const tables = new Map();
  for (const e of encs) {
    if (GRIND_SKIP.has(e.method) || LEGENDARY.has(e.dex) || !mon(e.dex)?.expYield) continue;
    const lv = grindLevels(e);
    if (!lv.length) continue;
    const lo = Math.min(...lv), hi = Math.max(...lv);
    const k = `${e.area || ''}|${e.method}`;   // one table per floor/area and method: you stand in one of them
    if (!tables.has(k)) tables.set(k, []);
    tables.get(k).push({ e, lo, hi, step: e.step, exp: grindExp(e.dex, (lo + hi) / 2), rate: parseFloat(e.rate) || 0 });
  }
  for (const slots of tables.values()) {
    const sum = slots.reduce((a, x) => a + x.rate, 0);
    for (const x of slots) x.w = sum > 0 ? x.rate / sum : 1 / slots.length;
  }
  return tables;
}
// One team member on one encounter table: EXP per hour, from every slot weighted by how often it shows up.
// A good matchup is fought (EXP for the KO ÷ time to find it, fight it and clean up; a risky one counts for less).
// A bad matchup you run from, which costs the time and gives nothing. Without an Exp. Share, a teammate you swap in
// to beat it earns half the EXP for each of you, since both of you took part, and costs a turn to switch.
function grindTableScore(m, method, slots, mates = []) {
  const good = [], bad = [];
  let exp = 0, time = 0, nav = null;
  for (const x of slots) {
    const find = grindFind(x), v = grindVs(m, x.e.dex, x.hi);
    if (v.ok) {
      const risky = v.d.theirHits <= v.d.myHits + 1, secs = find + GRIND_SEC.overhead + v.d.myHits * GRIND_SEC.turn;
      const y = { ...x, d: v.d, perTurn: x.exp / v.d.myHits, risky, perMin: x.exp * (risky ? 0.7 : 1) / secs * 60 };
      good.push(y); exp += x.w * x.exp * (risky ? 0.7 : 1); time += x.w * secs;
      if (grindSearchable(x.e)) { const ns = GRIND_SEC.dexnav + GRIND_SEC.overhead + v.d.myHits * GRIND_SEC.turn, nv = x.exp * (risky ? 0.7 : 1) / ns * 60; if (!nav || nv > nav.perMin) nav = { ...y, perMin: nv }; }
    } else {
      let swap = null;
      for (const t of mates) { const u = grindVs(t, x.e.dex, x.hi); if (u.ok && (!swap || u.d.myHits < swap.d.myHits)) swap = { m: t, d: u.d }; }
      bad.push({ ...x, d: v.d, swap, why: v.bad || `it can't win one-on-one at Lv ${m.level}` });
      if (swap) { exp += x.w * x.exp / 2; time += x.w * (find + GRIND_SEC.overhead + GRIND_SEC.swap + swap.d.myHits * GRIND_SEC.turn); }
      else time += x.w * (find + GRIND_SEC.overhead + GRIND_SEC.run);
    }
  }
  good.sort((a, b) => b.w * b.perMin - a.w * a.perMin); bad.sort((a, b) => b.w - a.w);
  const score = time ? exp / time * 3600 : 0;   // EXP per hour
  // the DexNav picks the fight, so a place with one great searchable Pokémon is nearly as good as that Pokémon
  const rank = nav ? Math.max(score, nav.perMin * 60 * 0.85) : score;
  return { method, area: slots[0].e.area || '', score, rank, good, bad, nav, chance: good.reduce((a, x) => a + x.w, 0) };
}
// The best encounter table at a place for one team member, or null
// Where you are in the story, from the same game state the rest of the app keeps (ticked places, beaten Leaders, HMs
// gotten, via progress.js), unless you set it yourself
const grindNow = () => cur().here && state.locations[cur().here] ? stageOf(cur().here) : Math.max(currentStage(), state.prog?.reached ?? 0);
const GRIND_FIELD = new Set(['old-rod', 'good-rod', 'super-rod', 'surf', 'rock-smash', 'dive']);
const grindUsable = locId => e => (!(GRIND_FIELD.has(e.method) || e.after) || (typeof encOpen === 'function' && encOpen(locId, e))) && !(e.later && e.need && typeof needMet === 'function' && !needMet(e.need, e.after));
function grindRouteFor(m, locId, stage, mates = []) {
  const loc = state.locations[locId];
  if (!loc) return null;
  // only what you can battle right now: Surf, a rod or Rock Smash slot (or one that waits on a story event) doesn't
  // count until you can use it, however good it looks; it's listed under "Not counted yet" instead
  const all = locView(loc).encs.filter(e => encStage(locId, e) <= stage), encs = all.filter(grindUsable(locId)), locked = [];
  for (const e of all) if (!grindUsable(locId)(e) && !GRIND_SKIP.has(e.method) && !LEGENDARY.has(e.dex)) { const n = (typeof needText === 'function' && needText(e)) || e.method; if (!locked.includes(n)) locked.push(n); }
  let best = null;
  for (const [k, slots] of grindTables(encs)) {
    const t = grindTableScore(m, slots[0].e.method, slots, mates);
    if (!best || t.rank > best.rank) best = t;
  }
  return best ? { ...best, loc: locId, locName: loc.name + (best.area ? `, ${best.area}` : ''), locked } : (locked.length ? { method: '', score: 0, rank: 0, good: [], bad: [], nav: null, chance: 0, loc: locId, locName: loc.name, locked } : null);
}
// Every place you can reach by this point, best route first. Only routes with a positive score count.
function grindRoutes(m, stage, mates = []) {
  const out = [];
  for (const l of state.index) {
    if (stageOf(l.id) > stage || GRIND_NO_BATTLE.has(l.id)) continue;
    const r = grindRouteFor(m, l.id, stage, mates);
    if (r && r.good.length && r.rank > 0) out.push(r);
  }
  return out.sort((a, b) => b.rank - a.rank || b.chance - a.chance);
}
const grindHr = r => `about ${(Math.round(r.score / 10) * 10).toLocaleString('en-US')} EXP an hour`;
const grindPct = w => `${Math.round(w * 100)}%`;
const grindLv = x => `Lv ${x.lo === x.hi ? x.lo : `${x.lo}-${x.hi}`}`;
const grindHurt = d => d.theirHits === Infinity ? "it can't hurt you" : d.theirHits >= d.myHits + 3 ? 'it barely scratches you' : d.theirHits <= d.myHits + 1 ? `watch out: it can hit back hard (${d.theirHits} hits beat you)` : `it needs ${d.theirHits} hits to beat you`;
// The lines under a route: what you will meet there, how often, and which ones to avoid
function grindRouteBody(r) {
  const good = r.good.map(x => `<div class="sub"><a href="#/mon/${x.e.dex}"><b>${esc(x.e.name)}</b></a> ${types(x.e.dex)} (${grindPct(x.w)}, ${grindLv(x)}): ${esc(x.d.mine.name)}${x.d.mine.mult >= 2 ? ' (super effective)' : ''} ${hitsText(x.d.myHits)}, about ${Math.round(x.perTurn)} EXP a turn; ${grindHurt(x.d)}.${grindEvText(x.e.dex) ? ` Trains ${grindEvText(x.e.dex)}.` : ''}</div>`).join('');
  const sw = r.bad.filter(x => x.swap), no = r.bad.filter(x => !x.swap);
  const bad = (sw.length ? `<div class="sub">Swap in a teammate for: ${sw.map(x => `${esc(x.e.name)} (${grindPct(x.w)}; ${esc(mon(x.swap.m.dex).name)} ${esc(x.swap.d.mine.name)} ${hitsText(x.swap.d.myHits)})`).join('; ')}, then switch back and keep training.</div>` : '')
    + (no.length ? `<div class="sub bad">Avoid: ${no.map(x => `${esc(x.e.name)} (${grindPct(x.w)}; ${esc(x.why)})`).join('; ')}.</div>` : '');
  const lock = r.locked && r.locked.length ? `<div class="sub note">Not counted yet, you can't get to it: ${r.locked.map(esc).join('; ')}.</div>` : '';
  const nav = r.nav ? `<div class="sub">DexNav tip: search for ${esc(r.nav.e.name)} to fight it every time.</div>` : '';
  return good + bad + nav + lock;
}
const grindWhere = r => `${esc(METHOD_LABEL[r.method] || r.method)}${r.chance < 0.995 ? `, ${grindPct(r.chance)} of fights are good ones` : ', every fight is a good one'}`;
// Pick one team member to see how this place scores for it: all its random encounters weighted by how often they show
// up, and a better place to train it if there is one (the same rules as the Training spots page)
function grindFor(members, now, target, locId) {
  if (!members.length) return '';
  const sel = members.find(m => m.dex === state.trainFor);
  let html = `<div class="note" style="margin-top:6px">Best here for:</div><div class="chips">${members.map(m =>
    `<button class="chip ${sel === m ? 'on' : ''}" data-trf="${m.dex}">${esc(mon(m.dex).name)}</button>`).join('')}</div>`;
  if (!sel) return html;
  const mates = members.filter(m => m !== sel), stage = Math.max(stageOf(locId), Math.min(target ? battleStage(target, target.location) : 0, grindNow()));  // only where you can go now
  const here = grindRouteFor(sel, locId, stageOf(locId), mates), best = grindRoutes(sel, stage, mates)[0];
  const head = `<b>${esc(mon(sel.dex).name)}</b> <span class="note">Lv ${sel.level}${target && sel.from === 'plan' ? ` on the way to ${esc(target.name)}` : ''} · ${sel.me.moves.map(esc).join(', ')}</span>`;
  let body;
  if (here && here.good.length && here.rank > 0) {
    body = `<div class="sub"><b>${grindHr(here)}</b> training here (${grindWhere(here)}).</div>${grindRouteBody(here)}`;
  } else body = `<div class="sub">${here && here.bad.length ? 'Most of what you meet here is a bad matchup for it on this visit.' : 'Nothing here is a good matchup for it on this visit.'}</div>${here ? grindRouteBody(here) : ''}`;
  if (best && best.loc !== locId && (!here || best.rank > here.rank * 1.15))
    body += `<div class="sub">A better place to train it: <a href="#/loc/${best.loc}"><b>${esc(best.locName)}</b></a>, ${grindHr(best)} (${grindWhere(best)}). <a href="#/tools/train">See all</a></div>`;
  else if (best && best.loc !== locId) body += `<div class="sub">${esc(best.locName)} scores about the same, so there is no need to go there.</div>`;
  else if (!best) body += `<div class="sub"><a href="#/tools/train">See the best places for it</a>.</div>`;
  return html + `<div class="grind trainfor">${head}${body}</div>`;
}
// tapping a name picks it (tap again to clear)
view.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-trf]');
  if (!b) return;
  state.trainFor = state.trainFor === +b.dataset.trf ? null : +b.dataset.trf;
  const y = window.scrollY; route(true); window.scrollTo(0, y);
});
// The card on a location page: the best now, and a better spot here once more of the area opens up.
function grindCard(locId, now, later = []) {
  if (GRIND_NO_BATTLE.has(locId)) return '';
  const picks = grindPicks(now);
  const laterBest = grindPicks(later, 1)[0];
  if (!picks.length && !laterBest) return '';
  const goals = typeof goalCard === 'function' ? goalCard(locId) : '';
  const tg = grindTarget(locId);
  const cap = tg ? `<p class="note">Next ${tg.t.class === 'Leader' ? 'Gym Leader' : esc(tg.t.class)}: ${esc(tg.t.name)}, top Pokémon Lv ${tg.ace}.${typeof SOFT_LEVEL_CAP !== 'undefined' && SOFT_LEVEL_CAP
    ? ` Seaglass's level cap (on by default) cuts EXP once your Pokémon pass about Lv ${tg.base}, so training past that is slow.` : ` Training to about Lv ${tg.ace} makes that battle much easier.`}</p>` : '';
  let html = `<div class="card grindcard" data-toc="Best to train on here"><b>Best Pokémon to train on here</b>${picks.length ? '' : '<p class="note">Nothing to battle here on your first visit.</p>'}`;
  const members = grindMembers(tg && tg.t);
  html += grindFor(members, now, tg && tg.t, locId);
  html += picks.map(x => grindRow(x, members, tg && tg.t)).join('') + cap;
  if (laterBest && (!picks.length || laterBest.exp > picks[0].exp * 1.25))
    html += `<details class="later"><summary>Better spot here: come back later</summary><p class="note">${esc(laterBest.e.name)} (${esc(METHOD_LABEL[laterBest.e.method] || laterBest.e.method)}, Lv ${laterBest.lo === laterBest.hi ? laterBest.lo : `${laterBest.lo}-${laterBest.hi}`}) gives about ${laterBest.exp} EXP a battle${typeof needText === 'function' && needText(laterBest.e) ? ` (${esc(needText(laterBest.e))})` : ''}.</p></details>`;
  html += `<p class="note"><a href="#/tools/train">Best training spots before your next battle</a></p>`;
  return goals + html + `<p class="note">EXP is for one Pokémon beating it in a wild battle${typeof SOFT_LEVEL_CAP !== 'undefined' ? '; the Exp. Share (from Scott in Petalburg) gives EXP to the rest of your party too' : ', split between the Pokémon that battled'}. A Lucky Egg gives 1.5×.</p></div>`;
}

// ---------- Training spots page (Tools) ----------
// Every place you can reach before a big battle (the next Gym Leader, Elite Four or Champion you haven't beaten, or
// one you pick), ranked by EXP per battle or by EVs of one stat, using what you can battle there by that point.
const GRIND_BIG = ['Leader', 'Elite Four', 'Champion'];
function grindSpots(stage, stat) {
  const best = new Map();
  for (const l of state.index) {
    if (stageOf(l.id) > stage || GRIND_NO_BATTLE.has(l.id)) continue;
    const encs = locView(state.locations[l.id]).encs.filter(e => encStage(l.id, e) <= stage && grindUsable(l.id)(e));
    for (const x of grindPicks(encs, 99)) {
      const ev = (mon(x.e.dex).ev || [])[stat] || 0;
      if (stat >= 0 && !ev) continue;
      const k = `${l.id}:${x.e.dex}`, y = { ...x, loc: l.id, locName: state.locations[l.id].name, ev };
      if (!best.has(k)) best.set(k, y);
    }
  }
  return [...best.values()].sort((a, b) => stat >= 0 ? b.ev - a.ev || b.exp - a.exp : b.exp - a.exp || b.rate - a.rate);
}
// ---------- Best training for each team member ----------
// For every Pokémon on your Battle plan team, as you have it now (or the Team plan team for that battle, if your Battle
// plan team is empty),
// the wild Pokémon it trains on best: one it beats one-on-one with its own moves at its level, scored by EXP per turn
// (EXP for the KO ÷ turns to KO, so a weaker Pokémon you OHKO can beat a stronger one that takes three hits), and as a
// tie-break the one that hits it least hard. Uses the same damage engine as the Battle plan, so typing, STAB, abilities
// and levels all count.
// Your team on the way to a battle: your Battle plan team as it is now (Mudkip stays Mudkip until you evolve it), else
// the Team plan team for that battle
function grindMembers(target) {
  const s = cur(), plan = target && state.teamPlan && pickOf('starter') && planOf(V(), pickOf('starter'));
  const legs = plan ? plan.legs : [], i = target ? legs.findIndex(l => l.battle.id === target.id) : -1;
  let members = [];
  if ((s.team || []).length) members = s.team.map(n => { const b = myBattler(n, typeof autoLevelOn === 'function' && autoLevelOn() ? autoLevelNow() : 10); return { dex: n, level: b.level, moves: b.moves, from: 'team', guessed: b.guessedLevel && !b.autoLevel }; });
  else if (i >= 0) {
    // the levels you have on the way to it: the last battle each one was in, else a couple below this battle's level
    members = legs[i].team.map(m => {
      const prev = legs.slice(0, i).reverse().map(l => l.team.find(x => x.dex === m.dex)).find(Boolean);
      return { dex: m.dex, level: prev ? prev.level : Math.max(2, m.level - 2), moves: m.moves || [], from: 'plan' };
    });
  }
  return members.map(m => ({ ...m, me: battler(m.dex, m.level, PLAYER_IV, m.moves.length ? m.moves : bestMoves(m.dex, m.level)) }));
}
// One team member against one wild Pokémon: no good if it can't win one-on-one, or if the wild one has (or will soon
// have) a super-effective move on it: a move it knows now, or an attacking type of its own (Pikachu against Mudkip)
function grindVs(m, dex, level) {
  const d = duel(m.me, battler(dex, level, 0, defaultMoves(dex, level)));
  const mine = mon(m.dex).types || [];
  // a type only counts if it has a damaging move of that type by about this level (Silcoon only knows Harden)
  const soon = (mon(dex).learnset || []).filter(([l]) => l <= level + 3).map(([, mv]) => state.moves[mv]).filter(mv => mv && mv.power > 1);
  const seType = (mon(dex).types || []).find(t => eff(t, mine) >= 2 && soon.some(mv => mv.type === t));
  const bad = d.threats[0] ? `${d.threats[0]} is super effective on it` : seType ? `${seType} moves are super effective on it` : '';
  return { d, ok: d.wins && d.myHits !== Infinity && !!d.mine && !bad, bad };
}
// One place per team member: the route with the best score (all its random encounters), not a hop between places
function grindTeam(target, stage) {
  const mates = grindMembers(target);
  return mates.map(m => {
    const routes = grindRoutes(m, stage, mates.filter(t => t !== m)), route = routes[0] || null;
    return { m, me: m.me, route, alt: routes[1] || null, picks: route ? [route] : [] };
  });
}
function grindTeamHtml(target, stage) {
  const rows = grindTeam(target, stage);
  if (!rows.length) return `<div class="card"><p class="note">Pick your starter on the <a href="#/plan">Team plan</a> page, or add your team in <a href="#/planner">Battle plan</a>, to see the best training for each team member.</p></div>`;
  const src = rows[0].m.from === 'plan' ? `your <a href="#/plan">Team plan</a> team for ${esc(target.name)}` : `your <a href="#/planner">Battle plan</a> team`;
  return `<h2>Best route for each team member</h2><div class="card grindcard"><p class="note">For ${src}: wild battles are random, so each place is scored in EXP per hour from everything you can meet there, weighted by how often it shows up, how fast you find and beat it, and the time lost running from or swapping out for bad matchups. One place per Pokémon, so you don't have to hop between routes.</p>${rows.map(({ m, me, route: r, alt }) =>
    `<div class="grind"><a href="#/mon/${m.dex}"><b>${esc(mon(m.dex).name)}</b></a> ${types(m.dex)} <span class="note">Lv ${m.level}${m.guessed ? ' (guessed)' : ''} · ${me.moves.map(esc).join(', ') || 'no moves'}</span>
    ${r ? `<div class="sub"><a href="#/loc/${r.loc}"><b>${esc(r.locName)}</b></a>: ${grindHr(r)} (${grindWhere(r)}).</div>${grindRouteBody(r)}${alt ? `<div class="sub note">Next best: ${esc(alt.locName)}, ${grindHr(alt)}.</div>` : ''}` : '<div class="sub">Nothing it beats one-on-one yet: train it with the Exp. Share or by switching it out.</div>'}</div>`).join('')}</div>`;
}
function renderTrainTool() {
  const s = cur(), t = (state.trainTool ||= { stat: -1, battle: null });
  // the Team plan loads on first use; draw again once it's here
  if (!state.teamPlan && pickOf('starter') && !state.trainPlanLoading) {
    state.trainPlanLoading = true;
    getJSON('data/team-plan.json').then(d => { state.teamPlan ||= d; if (location.hash.startsWith('#/tools/train')) renderTrainTool(); }).catch(() => {});
  }
  const ahead = (state.trainers || []).filter(x => GRIND_BIG.includes(x.class) && !s.checks[trainerKey(x.location, x)]);
  const target = ahead.find(x => x.id === t.battle) || ahead[0];
  if (!target) { view.innerHTML = '<div class="card"><p class="note">You have beaten every Gym Leader, the Elite Four and the Champion.</p></div>'; return; }
  const reach = battleStage(target, target.location), stage = Math.min(reach, grindNow());  // everything below is what you can get to right now
  const party = target.party || (typeof hvParty === 'function' ? hvParty(target) : null) || Object.values(target.byStarter || {})[0] || [];
  const ace = party.length ? Math.max(...party.map(p => p.level)) : null;
  const names = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'];
  const spots = grindSpots(stage, t.stat).slice(0, 12);
  const row = x => `<div class="grind"><a href="#/mon/${x.e.dex}"><b>${esc(x.e.name)}</b></a> ${types(x.e.dex)} · <a href="#/loc/${x.loc}">${esc(x.locName)}</a>
    <div class="sub">${esc(METHOD_LABEL[x.e.method] || x.e.method)} · Lv ${x.lo === x.hi ? x.lo : `${x.lo}-${x.hi}`}${x.e.rate ? ` · ${esc(x.e.rate)} of encounters` : ''}</div>
    <div class="sub">About ${x.exp} EXP a battle${grindEvText(x.e.dex) ? `, ${grindEvText(x.e.dex)} EV${(mon(x.e.dex).ev || []).reduce((a, b) => a + b, 0) > 1 ? 's' : ''}` : ''}.${(() => { const k = grindKO(x.e.dex, x.hi); return k ? ' ' + k : ''; })()}</div></div>`;
  view.innerHTML = `<div class="card"><p class="note">The best wild Pokémon to battle in every place you can reach before this battle, using only what you can find there by then.</p>
    <div class="note" style="margin-top:6px">Train for:</div><div class="chips">${ahead.slice(0, 4).map(x => `<button class="chip ${x === target ? 'on' : ''}" data-trb="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>
    <div class="note" style="margin-top:6px">Rank by:</div><div class="chips"><button class="chip ${t.stat < 0 ? 'on' : ''}" data-trs="-1">Most EXP</button>${names.map((n, i) => `<button class="chip ${t.stat === i ? 'on' : ''}" data-trs="${i}">${n} EVs</button>`).join('')}</div>
    ${ace ? `<p class="note">${esc(target.name)}'s top Pokémon is Lv ${ace}.${typeof SOFT_LEVEL_CAP !== 'undefined' && SOFT_LEVEL_CAP ? " Seaglass's level cap cuts EXP once you pass it." : ''}</p>` : ''}</div>
    <div class="card"><p class="note">Only what you can get to right now counts: no place past where you are in the story, and no Surf, rod, Rock Smash or story-locked spot until you can use it.${stage < reach ? ' Places before this battle that you have not reached yet are left out.' : ''}</p>${stagePicker('trainHere')}</div>
    ${grindTeamHtml(target, stage)}
    <h2>Most ${t.stat < 0 ? 'EXP' : `${names[t.stat]} EVs`} overall</h2><div class="card grindcard">${spots.length ? spots.map(row).join('') : '<p class="note">Nothing to battle for that yet.</p>'}</div>
    <p class="note">EXP per wild battle for one Pokémon (base EXP × level ÷ 7). A Lucky Egg gives 1.5×; a Macho Brace or Pokérus doubles EVs. See also <a href="#/tools/ev">EV training</a>.</p>`;
  bindStagePicker('trainHere', renderTrainTool);
  view.querySelectorAll('[data-trb]').forEach(b => b.onclick = () => { t.battle = b.dataset.trb; renderTrainTool(); });
  view.querySelectorAll('[data-trs]').forEach(b => b.onclick = () => { t.stat = +b.dataset.trs; renderTrainTool(); });
}
TOOLS.push({ id: 'train', title: 'Training spots', desc: 'The best wild Pokémon to battle for EXP or EVs before your next Gym Leader, and the best for each team member', render: renderTrainTool });
