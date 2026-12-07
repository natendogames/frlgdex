'use strict';
// Best Pokémon to train on (grind.js). Run with: node tests/grind.js
// Every location with wild Pokémon on a first visit shows the one or two that give the most EXP per battle. Picks come
// only from what you can battle there now (never gifts, trades, legendaries or "come back later" encounters), most EXP
// first, and the EXP matches the Gen 3 formula.
const { loadApp } = require('./harness');
let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; if (failures < 40) console.error('FAIL ' + m); } };
(async () => {
  const app = await loadApp(require('./files.json'));
  const { state, view } = app, get = app.get;
  const V = Object.keys(state.progress.saves)[0];
  state.progress.version = V;
  const grindPicks = get('grindPicks'), grindSearchable = get('grindSearchable'), encStage = get('encStage'), LEGENDARY = get('LEGENDARY');
  let shown = 0;
  for (const l of state.index) {
    const encs = get('locView')(state.locations[l.id]).encs, here = app.stageOf(l.id); // this version's encounters, as the page shows them
    const now = encs.filter(e => encStage(l.id, e) <= here);
    const picks = grindPicks(now);
    // rare ones (under 5%) only count when the DexNav can search for them
    const wild = now.filter(e => !['gift', 'trade', 'static', 'roaming', 'game-corner'].includes(e.method) && !LEGENDARY.has(e.dex) && !(e.rate && parseFloat(e.rate) < 5 && !grindSearchable(e)));
    if (wild.length) ok(picks.length >= 1 && picks.length <= 2, `${l.id}: ${picks.length} picks from ${wild.length} wild encounters`);
    for (const x of picks) {
      ok(now.includes(x.e), `${l.id}: ${x.e.name} is not a first-visit encounter`);
      ok(!['gift', 'trade', 'static', 'roaming'].includes(x.e.method) && !LEGENDARY.has(x.e.dex), `${l.id}: ${x.e.name} (${x.e.method}) should not be a pick`);
      ok(x.exp === Math.max(1, Math.floor(app.mon(x.e.dex).expYield * ((x.lo + x.hi) / 2) / 7)), `${l.id}: ${x.e.name} EXP ${x.exp}`);
    }
    // nothing on the list gives more EXP than the top pick
    if (picks.length) for (const e of wild) {
      const lv = (e.levels || '').split('-').map(Number).filter(n => n > 0);
      if (!lv.length || !app.mon(e.dex).expYield) continue;
      const exp = Math.max(1, Math.floor(app.mon(e.dex).expYield * ((Math.min(...lv) + Math.max(...lv)) / 2) / 7));
      ok(exp <= picks[0].exp, `${l.id}: ${e.name} gives ${exp} EXP, more than the top pick ${picks[0].e.name} (${picks[0].exp})`);
    }
    app.ctx.location.hash = `#/loc/${l.id}`; app.route(true);
    const has = view.innerHTML.includes('Best Pokémon to train on here');
    if (l.id === 'safari-zone') ok(!has, 'no training card in the Safari Zone: you cannot fight there');
    else if (picks.length) { shown++; ok(has, `${l.id}: the training card is on the page`); for (const x of picks) ok(view.innerHTML.includes(`About ${x.exp} EXP a battle`), `${l.id}: ${x.e.name} EXP shown`); }
  }
  ok(!get('grindRoutes')({ dex: 56, level: 50, moves: get('bestMoves')(56, 50), me: get('battler')(56, 50, get('PLAYER_IV'), get('bestMoves')(56, 50)) }, 999).some(r => r.loc === 'safari-zone'), 'the Safari Zone is never a training route');
  ok(shown > 20, `training card shown on ${shown} places`);
  // the Training spots page: only places you reach before the battle, and an EV ranking only lists that stat
  const grindSpots = get('grindSpots');
  const first = state.trainers.find(t => ['Leader', 'Elite Four', 'Champion'].includes(t.class)), st = app.battleStage(first, first.location);
  const exp = grindSpots(st, -1);
  ok(exp.length > 0, 'training spots before the first gym');
  ok(exp.every(x => app.stageOf(x.loc) <= st && encStage(x.loc, x.e) <= st), 'training spots are all reachable before the first gym');
  ok(exp.every(x => !['old-rod', 'good-rod', 'super-rod', 'surf', 'rock-smash', 'dive'].includes(x.e.method) || get('encOpen')(x.loc, x.e)), 'training spots never use Surf, rod or Rock Smash slots you cannot use yet');
  ok(exp.every((x, i) => !i || exp[i - 1].exp >= x.exp), 'training spots sorted by EXP');
  for (let k = 0; k < 6; k++) ok(grindSpots(st + 10, k).every(x => (app.mon(x.e.dex).ev || [])[k] > 0), `EV ranking ${k} only lists Pokémon that give it`);
  app.ctx.location.hash = '#/tools/train'; app.route(true);
  ok(view.innerHTML.includes('Train for:') && view.innerHTML.includes(first.name), 'Training spots page names the next big battle');
  // best training for each team member: every pick is a wild Pokémon it beats one-on-one, somewhere you can reach
  // before that battle, best EXP per turn first
  { const starter = (get('CHOICES') || []).find(c => c.id === 'starter');
    const opt = starter && (starter.options || [])[0];
    if (opt) {
      state.teamPlan = require('../data/team-plan.json');
      get('setPick')('starter', opt.key);
      const big = state.trainers.filter(t => ['Leader', 'Elite Four', 'Champion'].includes(t.class));
      // training is for the team you have now: a Mudkip on the Battle plan is trained as a Mudkip, not the Marshstomp
      // the Team plan expects by the gym
      ok(get('grindMembers')(big[0]).every(m => app.cur().team.includes(m.dex)) && get('grindMembers')(big[0]).length === app.cur().team.length, 'training uses the Battle plan team as it is now');
      for (const t of [big[0], big[Math.floor(big.length / 2)]]) {
        const st = app.battleStage(t, t.location), rows = get('grindTeam')(t, st);
        ok(rows.length > 0, `team training picks for ${t.name}`);
        for (const r of rows) {
          ok(!!r.route, `${t.name}: a training route for ${app.mon(r.m.dex).name}`);
          const o = r.route; if (!o) continue;
          ok(o.score > 0 && o.good.length > 0, `${t.name}: ${app.mon(r.m.dex).name} route ${o.loc} has a positive score`);
          ok(app.stageOf(o.loc) <= st, `${t.name}: ${o.loc} is reachable before the battle`);
          for (const x of o.good) {
            ok(x.d.wins && x.d.myHits < Infinity && get('grindVs')(r.m, x.e.dex, x.hi).ok, `${t.name}: ${app.mon(r.m.dex).name} vs ${x.e.name} at ${o.loc} is a bad matchup`);
            ok(encStage(o.loc, x.e) <= st, `${t.name}: ${x.e.name} at ${o.loc} is reachable before the battle`);
          }
          // Surf, rod and Rock Smash slots only count once you can use them (a fresh save can't yet)
          ok(![...o.good, ...o.bad].some(x => ['old-rod', 'good-rod', 'super-rod', 'surf', 'rock-smash', 'dive'].includes(x.e.method) && !get('encOpen')(o.loc, x.e)), `${t.name}: ${app.mon(r.m.dex).name} route ${o.loc} counts a slot you can't reach yet`);
          // one floor/area and one kind of encounter at a time: you stand in one of them
          ok([...o.good, ...o.bad].every(x => (x.e.area || '') === o.area && x.e.method === o.method), `${t.name}: route ${o.loc} mixes areas or methods`);
          // the one route is the best of every reachable place
          const all = get('grindRoutes')(r.m, st, rows.map(y => y.m).filter(y => y !== r.m));
          ok(all.every(y => y.rank <= o.rank + 1e-9), `${t.name}: ${app.mon(r.m.dex).name} route is the top score`);
        }
      }
      // picking one team member on a place's training card shows the best matchup there for it, never a bad one
      { const l = state.index.find(x => get('grindPicks')(get('locView')(state.locations[x.id]).encs.filter(e => encStage(x.id, e) <= app.stageOf(x.id))).length);
        app.ctx.location.hash = `#/loc/${l.id}`; app.route(true);
        ok(view.innerHTML.includes('data-trf='), `${l.id}: team member picker on the training card`);
        const dex = +(view.innerHTML.match(/data-trf="(\d+)"/) || [])[1];
        state.trainFor = dex; app.route(true);
        ok(view.innerHTML.includes('class="grind trainfor"'), `${l.id}: best matchup shown for ${app.mon(dex).name}`);
        state.trainFor = null; }
      // FireRed/LeafGreen before Brock: Mankey trains on Route 22 (Rattata and Mankey are 90% of its grass, all good
      // matchups or even), not on Route 1 where half the grass is Pidgey (flying beats Fighting). One route, never a hop.
      if (state.locations['route-22'] && state.locations['route-1'] && app.mon(56)?.name === 'Mankey') {
        const brock = state.trainers.find(t => t.class === 'Leader'), bst = app.battleStage(brock, brock.location);
        const m = { dex: 56, level: 6, moves: get('bestMoves')(56, 6), from: 'team' }; m.me = get('battler')(56, 6, get('PLAYER_IV'), m.moves);
        const rs = get('grindRoutes')(m, bst), r22 = rs.find(r => r.loc === 'route-22'), r1 = rs.find(r => r.loc === 'route-1');
        if (process.env.GRIND_DEBUG) console.log(rs.slice(0, 4).map(r => r.loc + ' ' + r.score.toFixed(1) + ' ' + r.method));
        ok(rs[0] && rs[0].loc === 'route-22', `Mankey before Brock trains on Route 22, got ${rs[0] && rs[0].loc}`);
        ok(r22 && (!r1 || r22.rank > r1.rank), 'Route 22 scores above Route 1 for Mankey');
        ok(r22 && r22.good.some(x => x.e.name === 'Rattata') && r22.good.some(x => x.e.name === 'Mankey'), 'Route 22 counts Rattata and Mankey together');
        ok(!r22 || r22.bad.every(x => x.e.name === 'Spearow'), 'Only Spearow is a bad matchup on Route 22');
        // no experience share, but you can swap: Pikachu handles Spearow, so Route 22 scores higher with it on the team
        const pk = { dex: 25, level: 6, moves: get('bestMoves')(25, 6), from: 'team' }; pk.me = get('battler')(25, 6, get('PLAYER_IV'), pk.moves);
        const rs2 = get('grindRoutes')(m, bst, [pk]), s22 = rs2.find(r => r.loc === 'route-22');
        ok(s22 && s22.score > r22.score, 'Route 22 scores higher for Mankey when Pikachu can cover Spearow');
        ok(s22 && s22.bad.find(x => x.e.name === 'Spearow')?.swap?.m.dex === 25, 'Spearow on Route 22 is covered by swapping in Pikachu');
        ok(rs2[0].loc === 'route-22', 'Route 22 is still the one route with Pikachu on the team');
        ok(r22 && r1 && r22.score > r1.score * 1.2, 'Route 22 clearly beats Route 1 in EXP an hour');
      }
      app.ctx.location.hash = '#/tools/train'; app.route(true);
      // everything is "can I get there right now": with the story position set at the first place, no later place is offered
      { const first = state.index[0].id, far = state.index[state.index.length - 1].id, was = app.cur().here;
        app.cur().here = first; app.ctx.location.hash = '#/tools/train'; app.route(true);
        const teamPart = view.innerHTML.split('Best route for each team member')[1] || '';
        const locs = [...teamPart.matchAll(/#\/loc\/([\w-]+)/g)].map(x => x[1]);
        ok(locs.every(id => app.stageOf(id) <= app.stageOf(first)), `training routes offered beyond the story position: ${locs.filter(id => app.stageOf(id) > app.stageOf(first))}`);
        app.cur().here = far; app.route(true);
        ok(!!view.innerHTML.includes('trainHere'), 'story position picker on the training page');
        if (was) app.cur().here = was; else delete app.cur().here; }
      ok(view.innerHTML.includes('Best route for each team member'), 'Training spots page shows the best route for each team member');
    }
  }
  // finding a battle (decomp): each fishing round is a 50% bite check (Super Rod plays up to 6 rounds), and Rock Smash
  // rolls once per rock smashed, not once per step, so neither can look faster than walking in grass
  { const f = get('grindFind'), slot = (method, step) => ({ e: { method }, step });
    ok(f(slot('old-rod')) < f(slot('good-rod')) && f(slot('good-rod')) < f(slot('super-rod')), 'Super Rod takes longer to land a bite than Good Rod, Good Rod than Old Rod');
    ok(f(slot('super-rod')) >= 30, `Super Rod about 15% of casts land: ${f(slot('super-rod'))}s`);
    ok(f(slot('rock-smash', 20)) >= 8 && f(slot('rock-smash', 20)) > 10 * f(slot('grass', 20)), `Rock Smash is per rock, not per step: ${f(slot('rock-smash', 20))}s vs grass ${f(slot('grass', 20))}s`); }
  if (failures) { console.error(`${failures} of ${checks} checks failed`); process.exit(1); }
  console.log(`grind: ${checks} checks passed, training picks on ${shown} places`);
})().catch(e => { console.error(e); process.exit(1); });
