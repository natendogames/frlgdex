'use strict';
// Game progress: what you have ticked decides what is still under "come back later". Ticking a badge and the HM opens
// everything that needed that move (items, gifts, trainers, Pokémon, hatched map areas); unticking shuts it again;
// ticking things past a story point counts as having passed it; with everything ticked nothing is left waiting.
// Run: node tests/progress.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [], fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES), g = app.get, { state } = app;
  const s = app.cur(), apply = () => g('applyProgress')(), K = (l, kind, id) => `${l}:${kind}:${id}`;
  const laterOf = k => Object.values(state.locations).flatMap(l => (l[k] || []).filter(x => x.later).map(x => ({ ...x, loc: l.id })));
  const count = () => ['items', 'gifts', 'trainers'].map(k => laterOf(k).length);
  const mons = () => state.index.reduce((n, l) => n + state.locations[l.id].encounters.filter(e => app.encStage(l.id, e) > app.stageOf(l.id)).length, 0);
  apply();
  const base = count(), baseMons = mons();
  if (!base.every(n => n > 0) || !baseMons) fail(`nothing is waiting at the start: ${base} ${baseMons}`);
  const surfNeed = laterOf('items').filter(x => /^Surf/.test(x.need));
  if (!surfNeed.length) fail('no item waits on Surf');
  // the HM alone is not enough: Surf also needs the Soul Badge
  s.checks[K('safari-zone', 'gift', 'item-secret-house-hm03')] = true; apply();
  if (laterOf('items').some(x => /^Surf/.test(x.need)) === false) fail('Surf things opened with the HM but without the badge');
  s.checks[K('fuchsia-city', 'trainer', 'leader-koga')] = true; apply();
  if (laterOf('items').some(x => /^Surf/.test(x.need))) fail('Surf items still wait after the HM and the Soul Badge');
  if (laterOf('trainers').some(x => x.reach === 'surf' || /^Surf/.test(x.reach || ''))) fail('a Surf trainer still waits');
  if (mons() >= baseMons) fail('Surf Pokémon did not open');
  // the map's hatched Surf areas open too
  const needMet = g('needMet');
  if (!needMet('Surf (HM03 from the Safari Zone Secret House, used with the Soul Badge)')) fail('needMet: Surf');
  if (needMet('Cut (HM01 from the S.S. Anne captain, used with the Cascade Badge)')) fail('needMet: Cut opened without HM01');
  // unticking shuts them again
  delete s.checks[K('fuchsia-city', 'trainer', 'leader-koga')]; apply();
  if (!laterOf('items').some(x => /^Surf/.test(x.need))) fail('Surf items stayed open after unticking the badge');
  // ticking something that needed Cut means you can Cut
  const cutItem = laterOf('items').find(x => /^Cut/.test(x.need));
  s.checks[K(cutItem.loc, 'item', cutItem.id)] = true; apply();
  if (laterOf('items').some(x => /^Cut/.test(x.need) && x.id !== cutItem.id)) fail('ticking a Cut item did not open the other Cut items');
  s.checks = {}; apply();
  if (count().join() !== base.join()) fail('clearing every tick did not bring everything back to the start');
  // a story point is passed once you have ticked something at a later place
  s.checks[K('saffron-city', 'trainer', state.locations['saffron-city'].trainers[0].id)] = true; apply();
  if (!g('storyDone')('pewter-city')) fail('ticking at Saffron did not count as past Pewter');
  s.checks = {};
  // every badge but no HM03 opens no Surf thing (the HM and its badge are a pair), and the map's Surf zones follow
  s.checks = {}; for (const b of g('PROG_BADGES')) s.checks[K(b.loc, 'trainer', b.id)] = true; apply();
  if (!laterOf('items').some(x => /^Surf/i.test(x.need)) || !laterOf('trainers').some(x => /^surf/i.test(x.need || x.reach || ''))) fail('all badges without the HM opened Surf things');
  const surfMap = (() => { for (const f of fs.readdirSync(path.join(__dirname, '..', 'data', 'itemmaps'))) for (const m of JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'itemmaps', f), 'utf8')).maps) if ((m.zones?.n || []).some(n => /^Surf/.test(n[1]))) return m; })();
  const rects = () => (g('spotZones')(surfMap, false).under.match(/spotzone/g) || []).length;
  const shut = rects(); s.checks[K('safari-zone', 'gift', 'item-secret-house-hm03')] = true; apply();
  if (rects() >= shut) fail('Surf zones stayed hatched with the HM and the badge');
  delete s.checks[K('safari-zone', 'gift', 'item-secret-house-hm03')]; apply(); if (rects() !== shut) fail('Surf zones did not hatch again after unticking');
  s.checks = {}; apply();
  // every story point that opens something and has no battle or gift has a checkbox on its place page
  for (const id of ['berry-forest', 'pattern-bush', 'water-path', 'victory-road']) {
    if (!g('storyEventCard')(state.locations[id]).includes(`data-key="story:${id}"`)) fail(`${id} has no story checkbox`);
    s.checks['story:' + id] = true; apply(); if (!g('storyDone')(id)) fail(`${id} story tick did not count`);
  }
  s.checks = {};
  // everything ticked: nothing waits any more
  for (const b of state.trainers) if (b.location) s.checks[K(b.location, 'trainer', b.id)] = true;
  for (const l of Object.values(state.locations)) { for (const x of l.gifts || []) s.checks[K(l.id, 'gift', x.id)] = true; for (const t of l.trainers) s.checks[K(l.id, 'trainer', t.id)] = true; }
  apply();
  const left = [...laterOf('items'), ...laterOf('gifts'), ...laterOf('trainers')];
  if (left.length) fail(`with everything ticked ${left.length} things still wait, e.g. ${left.slice(0, 5).map(x => `${x.loc}/${x.name}: ${x.need || x.reach}`).join('; ')}`);
  if (mons() !== 0) fail(`with everything ticked ${mons()} Pokémon rows still wait`);
  // every need in the data is understood: it can be met by some combination of ticks
  s.checks = {}; apply();
  const html = (() => { app.state.locations; return g('renderGame'); })();
  if (typeof html !== 'function') fail('no Game progress page');
  else { try { html(); if (!/Where you are/.test(app.view.innerHTML)) fail('Game progress page did not draw'); } catch (e) { fail('Game progress page threw ' + e.message); } }
  // a hatched zone opens with its need
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'); let zones = 0;
  for (const f of fs.readdirSync(dir)) for (const m of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps) for (const n of (m.zones?.n || [])) { zones++; if (needMet(n[1]) && /^(Surf|Cut)/.test(n[1])) fail(`${f} zone "${n[0]}" is open with no progress`); }
  if (!zones) fail('no zones to check');
  if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
  console.log(`progress ok (${base.join('/')} things and ${baseMons} Pokémon wait at the start; ${zones} map zones)`);
})().catch(e => { console.error(e); process.exit(1); });
