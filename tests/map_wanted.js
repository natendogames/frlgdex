'use strict';
// Wanted Pokémon on maps (spotWanted in shared/itemmap.js). Run with: node tests/map_wanted.js
// A Pokémon the Battle plan or Team plan wants for your next two gyms (highvalue.js) shows on the map where it lives:
// a pill on the grass/water/rocks if you can catch it now, "Come back later" with its need if not. Never a caught
// Pokémon, never a legendary, never one the high-value logic didn't flag; the layer chip turns it off. No saved state.
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; if (failures < 40) console.error('FAIL ' + m); } };
(async () => {
  const app = await loadApp(FILES), { state } = app, g = app.get;
  const V = Object.keys(state.progress.saves)[0];
  state.progress.version = V;
  state.teamPlan = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/team-plan.json'), 'utf8'));
  const spotEnc = g('spotEnc'), spotWild = g('spotWild'), spotWanted = g('spotWanted'), spotWantedPills = g('spotWantedPills'), spotWantedCard = g('spotWantedCard'), highValue = g('highValue'), LEGENDARY = g('LEGENDARY'), spotLayerSet = g('spotLayerSet');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'), all = {};
  for (const f of fs.readdirSync(dir)) all[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps;
  const s = () => state.progress.saves[V], trainers = state.trainers;
  let shown = 0, laterShown = 0, pills = 0;
  for (const st of Object.keys(app.STARTER_BASE)) {
    const plan = app.planOf(V, st);
    for (let k = 0; k < trainers.length; k += 3) {
      state.progress.saves[V] = { caught: {}, checks: {}, team: [], picks: { starter: st }, teamMeta: {} };
      for (let j = 0; j < k; j++) s().checks[app.trainerKey(trainers[j].location, trainers[j])] = true;
      const leg = plan?.legs.find(l => l.battle.id === trainers[k].id);
      if (leg) for (const m of leg.team) { s().team.push(m.dex); s().caught[m.dex] = 'team'; s().teamMeta[m.dex] = { level: m.level, moves: [0, 1, 2, 3].map(i => m.moves[i] || '') }; }
      s().here = trainers[k].location;
      const hv = highValue();
      for (const [lid, ms] of Object.entries(all)) {
        const loc = state.locations[lid];
        for (const m of ms) {
          const W = m.w * 8;
          const list = spotWanted(loc, m), pl = spotWantedPills(m, loc, W, 8), card = spotWantedCard(m, loc);
          const nowN = list.reduce((a, w) => a + w.now.length, 0);
          for (const w of list) for (const x of [...w.now, ...w.later]) {
            shown++;
            const where = `${st} @${trainers[k].id} ${lid}/${m.map}: #${x.e.dex}`;
            ok(hv.has(+x.e.dex), `${where} shown but not high-value`);
            ok(!s().caught[x.e.dex], `${where} is caught`);
            ok(!LEGENDARY.has(+x.e.dex), `${where} is a legendary`);
            ok(card.includes(x.e.name) && card.includes(`data-key="dex:${x.e.dex}"`) && card.includes('class="tag hv'), `${where} missing from the card with its box and ★`);
          }
          for (const w of list) for (const x of w.later) { laterShown++; ok(!w.now.some(y => y.e.dex === x.e.dex), `${lid}: #${x.e.dex} is both now and later`); ok(x.need, `${lid}/${m.map}: later #${x.e.dex} says nothing about what it needs`); }
          // the badge is small and never sits on an item, trainer, gift, door, sign or person when a free tile exists
          for (const w of list) if (w.now.length) {
            const c = g('spotKindCenter')(m, w.kind), occ = [...(m.items || []), ...(m.trainers || []), ...(m.gifts || []), ...(m.special || [])].map(o => o.x + ',' + o.y).concat((m.doors || []).concat(m.signs || [], m.objects || []).map(d => d[0] + ',' + d[1]));
            const e = g('spotEnc')(m), free = w.kind === 'rock' ? 1 : [...e].some((ch, i) => ch === w.kind && !occ.includes(i % m.w + ',' + Math.floor(i / m.w)));
            if (w.kind !== 'rock' && free) ok(!occ.includes(c[0] + ',' + c[1]), `${lid}/${m.map}: ★ badge sits on a marker`);
          }
          ok(!/width="\d{2,}"/.test(pl.replace(/width="16"/g, '')), `${lid}/${m.map}: ★ badge is large`);
          if (nowN) { pills++; ok(pl.includes('data-wildpill') && pl.includes('★'), `${lid}/${m.map}: catchable now but no pill`); }
          else ok(pl === '', `${lid}/${m.map}: pill with nothing catchable now`);
          if (list.length) ok(/Pokémon on this map/.test(card) && (!list.some(w => w.later.length) || /Come back later/.test(card)), `${lid}/${m.map}: card shape`);
          // every wild Pokémon of the place's list for this map has its caught box on the card
          for (const kind of ['1', '2']) if (spotEnc(m).includes(kind)) for (const e of spotWild(loc, m, kind)) ok(card.includes(`data-key="dex:${e.dex}"`), `${lid}/${m.map}: ${e.name} has no box on the map card`);
        }
      }
    }
  }
  ok(shown > 50 && pills > 10 && laterShown > 0, `too little coverage: ${shown} shown, ${pills} pills, ${laterShown} later`);
  // caught one disappears; layer chip off hides the card; the pill is drawn on the map only when the layer is on
  state.progress.saves[V] = { caught: {}, checks: {}, team: [], picks: { starter: Object.keys(app.STARTER_BASE)[0] }, teamMeta: {} };
  let target = null;
  for (const [lid, ms] of Object.entries(all)) for (const m of ms) if (!target) { const w = spotWanted(state.locations[lid], m).find(w => w.now.length); if (w) target = { lid, m, dex: w.now[0].e.dex }; }
  if (target) {
    const loc = state.locations[target.lid];
    ok(g('spotSvg')(target.m, loc, null, s().checks, g('spotOpts')()).includes('data-wildpill'), 'pill missing on the drawn map');
    s().caught[target.dex] = true;
    ok(!spotWanted(loc, target.m).some(w => w.now.some(x => x.e.dex === target.dex)), 'caught Pokémon still wanted');
    delete s().caught[target.dex];
    spotLayerSet('wanted', false);
    ok(spotWantedCard(target.m, loc) === '' && !g('spotSvg')(target.m, loc, null, s().checks, g('spotOpts')()).includes('data-wildpill'), 'layer off still draws wanted');
    spotLayerSet('wanted', true);
  } else ok(false, 'no wanted Pokémon found on any map');
  console.log(`${checks} checks, ${shown} wanted rows (${laterShown} come-back-later), ${pills} pills`);
  if (failures) { console.error(failures + ' failures'); process.exit(1); }
})();
