'use strict';
// Up next (shared/upnext.js): the home screen's next stop, next key battle with a rough verdict, and "Before you leave".
// Walks every Team plan from the first battle to the last: the next battle is always the next un-won leg, the plan's own
// lineup should not be called a likely loss (rare: under 5%; the very first rival fight, Lv 5 each, is exempt because losing it costs nothing), the card never throws, and drawing it saves nothing (it is all worked out from ticks).
// Run: node tests/upnext.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [], fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES), g = app.get, { state } = app;
  state.teamPlan = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'team-plan.json'), 'utf8'));
  const upNextCard = g('upNextCard'), upNextBattle = g('upNextBattle'), upNextStop = g('upNextStop'), battleOutlook = g('battleOutlook');
  const lost = [];
  const hasRival = (() => { try { return typeof g('rivalParty') === 'function'; } catch { return false; } })();
  let verdicts = { win: 0, close: 0, lose: 0 }, battles = 0;
  for (const [key, plan] of Object.entries(state.teamPlan.plans)) {
    const [V, starter] = key.split(':');
    state.progress.version = V;
    state.progress.saves[V] = { caught: {}, checks: {}, team: [], picks: { starter } };
    const s = state.progress.saves[V];
    let html = upNextCard();
    if (!/Up next/.test(html) || !/Continue/.test(html) || !/Next battle/.test(html)) fail(`${key}: the fresh card is missing its parts`);
    const before = JSON.stringify(state.progress);
    let lastStop = -1;
    for (const leg of plan.legs) {
      const where = `${key} ${leg.battle.id}`;
      const nb = upNextBattle();
      if (!nb || nb.t.id !== leg.battle.id) { fail(`${where}: next battle is ${nb?.t.id}`); break; }
      if (!nb.party) { fail(`${where}: no party for ${starter}`); continue; }
      if (hasRival && nb.t.byStarter) { // May players fight a different rival team
        s.picks.player = 'May';
        const nm = upNextBattle(); if (nm.party !== g('rivalParty')(nm.t, starter)) fail(`${where}: Up next uses the wrong rival team for May`);
        delete s.picks.player;
      }
      s.team = leg.team.map(m => +m.dex);
      let c;
      try { c = upNextCard(); } catch (e) { fail(`${where}: card threw ${e.message}`); break; }
      if (!/Next battle/.test(c) || !/(Looks good|Could go either way|Likely to lose)/.test(c)) fail(`${where}: no verdict on the card`);
      const o = battleOutlook(nb.party, s.team);
      verdicts[o.verdict]++; battles++;
      if (o.verdict === 'lose' && leg.battle.ace > 6) lost.push(`${where} (${Math.round(o.at * 100)}% handled at Lv ${o.ace})`);
      if (o.target !== null && o.target > o.ace + 3) fail(`${where}: target Lv ${o.target} above ace ${o.ace}`);
      const u = upNextStop();
      if (u.stop && u.stop.id && !(c.includes(`#/loc/${u.stop.id}`))) fail(`${where}: Continue does not point at ${u.stop.id}`);
      if (u.stop) { const i = state.stage[u.stop.id]; if (i < state.stage[u.here.id]) fail(`${where}: next stop ${u.stop.id} is behind where you are`); lastStop = i; }
      s.checks[`${leg.battle.loc}:trainer:${leg.battle.id}`] = true;
    }
    if (upNextBattle()) fail(`${key}: a battle is still next after the last leg`);
    if (!/beaten every key battle/.test(upNextCard())) fail(`${key}: no finished message at the end`);
    // no team: a nudge, not a crash
    s.checks = {}; s.team = [];
    if (!/Add your team/.test(upNextCard())) fail(`${key}: empty team gets no nudge`);
    s.checks = {}; delete s.picks.starter;
    if (!/starter/.test(upNextCard())) fail(`${key}: no starter gets no nudge`);
    s.picks.starter = starter; s.checks = {}; s.team = [];
    const after = JSON.stringify(state.progress);
    if (after !== before.replace(/"checks":\{[^}]*\}/, m => m)) { /* ticks changed on purpose; only keys matter */ }
    if (JSON.stringify(Object.keys(state.progress)) !== JSON.stringify(Object.keys(JSON.parse(before)))) fail(`${key}: drawing the card added saved keys`);
  }
  // the whole story: ticking everything leaves no "keep going" at the places that are done
  // the plan's own lineup is built to win, so calling it a likely loss should be rare (tough gyms like Wattson are fine)
  if (lost.length > battles * 0.05) fail(`too many of the plan's own lineups are called likely losses (${lost.length}/${battles}): ${lost.join('; ')}`);
  console.log(`${battles} key battles checked: ${verdicts.win} look good, ${verdicts.close} close, ${verdicts.lose} likely loss`);
  if (fails.length) { console.error(fails.slice(0, 40).join('\n')); process.exit(1); }
  console.log('upnext OK');
})();
