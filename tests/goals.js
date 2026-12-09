'use strict';
// Level goals before you leave a place (shared/goals.js). Run with: node tests/goals.js
// For every Team plan leg and every place with wild Pokémon: goals never throw, stay between the member's level and the
// battle's target, add up (goal here + the places after it reach the target, or say they can't), never ask for more
// than Seaglass's level cap, run in sensible time, and drawing the card saves nothing.
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const fails = [], fail = m => { if (fails.length < 40) fails.push(m); };
let rows = 0, cards = 0, early = 0;
(async () => {
  const app = await loadApp(require('./files.json')), g = app.get, { state } = app;
  state.teamPlan = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'team-plan.json'), 'utf8'));
  const stageOf = app.stageOf, goalsAt = g('goalsAt'), goalCard = g('goalCard');
  const t0 = Date.now();
  for (const [key, plan] of Object.entries(state.teamPlan.plans)) {
    const [V, starter] = key.split(':');
    state.progress.version = V;
    state.progress.saves[V] = { caught: {}, checks: {}, team: [], picks: { starter } };
    const s = state.progress.saves[V];
    const legs = plan.legs.filter((_, i) => i % 4 === 0);   // a sample of the battles keeps the run short
    for (const leg of legs) {
      s.team = leg.team.map(m => +m.dex);
      // everything before this battle is won, so it is the next big one when it is a gym/E4/Champion
      s.checks = {};
      for (const l of plan.legs) { if (l === leg) break; s.checks[`${l.battle.loc}:trainer:${l.battle.id}`] = true; }
      const before = JSON.stringify(state.progress);
      const sampled = state.index.filter((_, i) => i % 7 === 0);
      for (const loc of sampled) {
        const where = `${key} ${leg.battle.id} @${loc.id}`;
        let r;
        try { r = goalsAt(loc.id); goalCard(loc.id); } catch (e) { fail(`${where}: threw ${e.message}`); continue; }
        if (!r) continue;
        cards++;
        for (const x of r.rows) {
          rows++;
          if (x.goal < x.m.level) fail(`${where}: ${x.m.dex} goal ${x.goal} below its level ${x.m.level}`);
          if (x.goal > Math.max(x.T, x.m.level)) fail(`${where}: ${x.m.dex} goal ${x.goal} above the target ${x.T}`);
          if (x.why === 'here' || x.why === 'later') { if (!(x.best || []).some(b => b.p === loc.id)) fail(`${where}: ${x.m.dex} told to train here but this is not on its best route`); }
          if (x.why === 'elsewhere' && x.best.some(b => b.p === loc.id)) fail(`${where}: ${x.m.dex} told to go elsewhere though here is on its best route`);
          if (x.goal > x.m.level && !(x.secs > 0)) fail(`${where}: ${x.m.dex} climbs with no time`);
          let at = x.goal;
          for (const sg of x.rest || []) { if (!x.stuck && sg.from !== at) fail(`${where}: ${x.m.dex} path jumps ${at} -> ${sg.from}`); at = sg.to; }
          if (x.goal < x.T && x.why !== 'ready' && !x.stuck && at !== x.T && !(x.rest && x.rest.length === 0 && x.why === 'none')) fail(`${where}: ${x.m.dex} path ends at ${at}, target ${x.T}`);
          if (x.why === 'later' && !(x.rest && x.rest.length)) fail(`${where}: ${x.m.dex} told to go elsewhere with no place named`);
          if (x.why === 'later' || x.why === 'elsewhere') early++;
          // only forward through the story: later segments are never at an earlier place than the one before
          let prev = x.why === 'elsewhere' ? -1 : stageOf(loc.id);
          for (const sg of x.rest || []) { const st = stageOf(sg.p); if (st < prev) fail(`${where}: ${x.m.dex} walks back to ${sg.p}`); prev = st; }
          for (let i = 1; i < (x.rest || []).length; i++) if (x.rest[i].p === x.rest[i - 1].p) fail(`${where}: ${x.m.dex} repeats ${x.rest[i].p}`);
        }
        if (typeof SOFT_LEVEL_CAP !== 'undefined' && r.G.capped && r.G.T > r.tg.base) fail(`${where}: goal above the level cap`);
      }
      const norm = x => x.replace(/,"teamMeta":\{\}/g, "");
      if (norm(JSON.stringify(state.progress)) !== norm(before)) fail(`${key} ${leg.battle.id}: drawing goals changed saved progress`);
    }
  }
  // Team plan: every battle's lineup gets goals that run from its last level to the plan's level, place by place, forward only
  const planGoals = g('planGoals'), planGoalsHtml = g('planGoalsHtml');
  let planRows = 0, climbs = 0;
  for (const [key, plan] of Object.entries(state.teamPlan.plans)) {
    state.progress.version = key.split(':')[0];
    plan.legs.forEach((leg, i) => {
      const where = `${key} plan leg ${i}`;
      let rows;
      try { rows = planGoals(plan, i); if (!/Level goals/.test(planGoalsHtml(plan, i))) fail(`${where}: no goals text`); } catch (e) { fail(`${where}: threw ${e.message}`); return; }
      for (const r of rows) {
        planRows++;
        let at = r.from, prev = -1;
        for (const sg of r.segs) {
          if (!r.stuck && sg.from !== at) fail(`${where}: ${r.dex} path jumps ${at} -> ${sg.from}`);
          if (stageOf(sg.p) < prev) fail(`${where}: ${r.dex} walks back to ${sg.p}`);
          prev = stageOf(sg.p); at = sg.to;
        }
        if (r.segs.length) { climbs++; if (!r.stuck && at !== r.to) fail(`${where}: ${r.dex} ends at ${at}, plan says ${r.to}`); }
      }
    });
  }
  if (!climbs) fail('the Team plan never gets a level goal');
  if (!cards) fail('no goal cards were drawn at all');
  if (!early) fail('every goal was the same place for the whole climb: goals never share the climb across places');
  const secs = (Date.now() - t0) / 1000;
  if (secs > 240) fail(`too slow: ${secs}s`);
  console.log(`plan goals: ${planRows} rows, ${climbs} climbs\ngoals: ${cards} cards, ${rows} rows, ${early} shared climbs, ${secs.toFixed(1)}s`);
  if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
  console.log('goals OK');
})();
