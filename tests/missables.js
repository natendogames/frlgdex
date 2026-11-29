'use strict';
// The "Before you leave" card only lists gifts you could really walk past on a first visit. A gift handed over in a
// scene the game plays by itself (a coord event or map script, found by scripts/scenes.py), a gift the story can't go
// on without (STORY_GIFTS in the build), a later, conditional or traded gift never shows there. Renders every place
// and checks the card, plus known cases in tests/missables_cases.json (e.g. Scott's Exp. Share in Seaglass's Petalburg).
// Run: node tests/missables.js
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const CASES = require('./missables_cases.json');
const fails = [];
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get;
  const beforeYouLeave = g('beforeYouLeave');
  const onCard = {};
  let cards = 0, forced = 0;
  for (const l of state.index) {
    const loc = state.locations[l.id];
    forced += loc.gifts.filter(x => x.forced).length;
    const h = beforeYouLeave(loc) || '';
    if (h) cards++;
    // the card renders each gift as <b>name</b> (giver, where)
    onCard[l.id] = new Set([...h.matchAll(/<b>([^<]+)<\/b> \(/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')));
    for (const gf of loc.gifts) {
      if (!onCard[l.id].has(gf.name)) continue;
      if (gf.forced) fails.push(`${l.id}: ${gf.name} (${gf.from}) is ${gf.forced === 'scene' ? 'given in a scene you can\'t skip' : 'needed for the story'} but the card calls it easy to miss`);
      if (gf.later) fails.push(`${l.id}: ${gf.name} comes later but is on the Before you leave card`);
      if (/^Trade/.test(gf.name)) fails.push(`${l.id}: trade ${gf.name} is on the Before you leave card`);
    }
  }
  for (const [lid, name] of CASES.notOnCard) {
    if (!state.locations[lid] || !state.locations[lid].gifts.some(x => x.name === name)) fails.push(`case ${lid} ${name}: no such gift`);
    else if (onCard[lid].has(name)) fails.push(`${lid}: ${name} must not be on the Before you leave card`);
  }
  for (const [lid, name] of CASES.onCard) {
    if (!state.locations[lid] || !state.locations[lid].gifts.some(x => x.name === name)) fails.push(`case ${lid} ${name}: no such gift`);
    else if (!onCard[lid].has(name)) fails.push(`${lid}: ${name} is easy to miss and should be on the Before you leave card`);
  }
  if (!forced) fails.push('no gift is marked forced: did the build run scripts/scenes.py?');
  if (fails.length) { console.error(fails.join('\n')); console.error(`\n${fails.length} failure(s)`); process.exit(1); }
  console.log(`missables: ${cards} Before you leave cards, ${forced} forced gifts kept off them, ${CASES.notOnCard.length + CASES.onCard.length} known cases pass`);
})().catch(e => { console.error(e); process.exit(1); });
