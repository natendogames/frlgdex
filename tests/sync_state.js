'use strict';
// Everything the player sets must be part of the cloud-synced progress file, except an explicit device-only list.
//  1. Static: no file but app.js touches localStorage/sessionStorage/cookies/IndexedDB, and app.js only uses the keys below.
//  2. Runtime: map options and layer chips land in progress.prefs (which sync), not in their own localStorage keys;
//     old localStorage keys are folded in once.
//  3. Merge: two devices that each ticked something offline keep both ticks, and an old-format save still loads.
// Run: node tests/sync_state.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const ROOT = path.join(__dirname, '..');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);

// device-only storage: SYNC_KEY holds which email this device syncs as and whether it has unsynced changes.
// A key made only of these names/strings is allowed; anything else must go in progress (STORE_KEY).
const DEVICE_ONLY = ['SYNC_KEY'];
const SYNCED = ['STORE_KEY'];
const LEGACY_READ_ONLY = [/^'spot-' \+ k$/, /^STORE_KEY \+ ':maplayers'$/]; // migratePrefs: read once, then removeItem

// ---- 1. static scan
const sources = [...fs.readdirSync(ROOT).filter(f => /\.(js|html)$/.test(f)), ...fs.readdirSync(path.join(ROOT, 'shared')).filter(f => f.endsWith('.js')).map(f => 'shared/' + f)];
for (const f of sources) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of src.matchAll(/\b(localStorage|sessionStorage)\.(\w+)\(([^)]*)\)/g)) {
    const [, store, op, argRaw] = m, arg = argRaw.split(',')[0].trim();
    const where = `${f}: ${store}.${op}(${arg})`;
    if (f !== 'app.js') { fail(`${where}: only app.js may use ${store}; put the setting in progress.prefs (synced) or add a device-only key with a reason`); continue; }
    if (store === 'sessionStorage') { fail(`${where}: sessionStorage is not synced`); continue; }
    if (SYNCED.includes(arg) || DEVICE_ONLY.includes(arg)) continue;
    if (LEGACY_READ_ONLY.some(re => re.test(arg)) && ['getItem', 'removeItem'].includes(op)) continue;
    fail(`${where}: key is neither the synced progress nor an allowed device-only key`);
  }
  if (/document\.cookie|indexedDB/.test(src)) fail(`${f}: cookies/IndexedDB are not synced`);
}

const HAS_LAYERS_SRC = /function spotLayerSet/.test(fs.readFileSync(path.join(ROOT, 'shared', 'itemmap.js'), 'utf8'));
(async () => {
  const HAS_LAYERS = HAS_LAYERS_SRC;
  const app = await loadApp(FILES);
  const ctx = app.ctx, g = app.get, { state } = app;
  // record every key written to localStorage
  const written = new Set(), ls = ctx.localStorage, set0 = ls.setItem;
  ls.setItem = (k, v) => { written.add(k); set0(k, v); };

  // ---- 2. map options and layers live in progress.prefs
  g('setPref')('spot-first', true);
  if (g('pref')('spot-first', false) !== true) fail('setPref/pref round trip failed');
  if (!state.progress.prefs || state.progress.prefs['spot-first'] !== true) fail('map option not in progress.prefs');
  if (HAS_LAYERS) {
    g('spotLayerSet')('wild', true);
    if (!state.progress.prefs.layers || state.progress.prefs.layers.wild !== true) fail('map layer chip not in progress.prefs');
    if (g('spotLayers')().wild !== true) fail('spotLayers does not read progress.prefs');
  }
  const opts = g('spotOpts')();
  if (opts.first !== true) fail('spotOpts does not read progress.prefs');
  const extra = [...written].filter(k => !/-progress-v1$|-sync-v1$/.test(k));
  if (extra.length) fail('wrote localStorage keys outside the synced progress: ' + extra.join(', '));

  // old localStorage keys are folded into prefs once, then removed
  const legacy = { saves: {} };
  ls.setItem('spot-route', '0'); ls.setItem(g('STORE_KEY') + ':maplayers', JSON.stringify({ items: false }));
  const mig = g('migratePrefs')(legacy);
  if (mig.prefs['spot-route'] !== false) fail('legacy spot-route not migrated');
  if (HAS_LAYERS && mig.prefs.layers?.items !== false) fail('legacy map layers not migrated');
  if (ls.getItem('spot-route') !== null || ls.getItem(g('STORE_KEY') + ':maplayers') !== null) fail('legacy keys not removed after migration');

  // prefs and every other top-level field survive the sync round trip (what the worker stores is the progress JSON)
  const wire = JSON.parse(JSON.stringify(state.progress));
  state.progress.autoTeam = false;
  for (const k of ['prefs', 'hideDone', 'saves']) if (!(k in wire)) fail(`progress is missing "${k}" so it would not sync`);
  const back = g('normaliseProgress')(JSON.parse(JSON.stringify(wire)));
  if (back.prefs['spot-first'] !== true) fail('prefs lost through normaliseProgress');

  // ---- 3. merge
  const v = state.progress.version, mk = f => { const p = g('normaliseProgress')(JSON.parse(JSON.stringify(wire))); f(p.saves[v]); return p; };
  const a = mk(s => { s.checks['x:item:1'] = true; s.caught[1] = true; s.picks.starter = 'a'; s.team = [1]; s['story:test'] = 1; });
  const b = mk(s => { s.checks['y:item:2'] = true; s.caught[2] = true; s.picks.fossil = 'b'; s.team = [2, 3]; s.newThing = { deep: { on: true } }; });
  const merged = g('mergeProgress')(a, b), ms = merged.saves[v];
  for (const [what, ok] of [['check x', ms.checks['x:item:1']], ['check y', ms.checks['y:item:2']], ['caught 1', ms.caught[1]], ['caught 2', ms.caught[2]],
    ['pick starter', ms.picks.starter === 'a'], ['pick fossil', ms.picks.fossil === 'b'], ['unknown nested state', ms.newThing?.deep?.on === true],
    ['story flag', ms['story:test'] === 1], ['this device team wins', ms.team.join() === '1']])
    if (!ok) fail(`merge lost ${what}`);
  if (g('mergeProgress')(b, a).saves[v].checks['x:item:1'] !== true) fail('merge is not symmetric for ticks');
  // an old-format cloud save (no prefs, no picks) still loads and merges
  const old = { version: v, hideDone: false, saves: { [v]: { caught: { 5: true }, checks: { z: true }, team: [] } } };
  const m2 = g('mergeProgress')(a, old);
  if (!m2.saves[v].caught[5] || !m2.saves[v].checks.z || !m2.saves[v].checks['x:item:1'] || !m2.prefs) fail('old-format save did not merge');
  if (g('mergeProgress')(a, null).saves[v].checks['x:item:1'] !== true) fail('merge with nothing failed');

  // reviewer cases, both argument orders: shiny hunts by Pokémon, Nuzlocke dead stays dead, settings come from the newer side
  const D = (u, f) => { const p = mk(f); p.updatedAt = u; return p; };
  for (const swap of [false, true]) {
    const x = D(100, s => { s.shiny = [{ dex: 16, count: 500 }]; s.nuz = { on: true, dupes: true, areas: { r1: { dex: 1, status: 'alive' } } }; });
    x.autoTeam = true; x.hideDone = false; x.prefs['spot-route'] = true;
    const y = D(200, s => { s.shiny = [{ dex: 16, count: 900 }, { dex: 19, count: 300 }]; s.nuz = { on: true, dupes: true, areas: { r1: { dex: 1, status: 'dead' } } }; });
    y.autoTeam = false; y.hideDone = true; y.prefs['spot-route'] = false;
    const m = swap ? g('mergeProgress')(y, x) : g('mergeProgress')(x, y), t = m.saves[v], tag = swap ? ' (swapped)' : '';
    const sh = Object.fromEntries((t.shiny || []).map(h => [h.dex, h.count]));
    if (sh[16] !== 900 || sh[19] !== 300 || t.shiny.length !== 2) fail('shiny hunts not merged by Pokémon' + tag);
    if (t.nuz.areas.r1.status !== 'dead') fail('Nuzlocke dead Pokémon revived' + tag);
    if (m.autoTeam !== false || m.hideDone !== true || m.prefs['spot-route'] !== false) fail('settings turned off on the newer device came back on' + tag);
  }
  const lg = D(300, () => {}); lg.version = Object.keys(lg.saves)[0];
  if (g('mergeProgress')(D(0, () => {}), lg).version !== lg.version) fail('version not taken from the newer save');
  if (!(() => { g('setPref')('x', 1); return state.progress.updatedAt > 0; })()) fail('save() does not stamp progress.updatedAt');

  // an empty list never beats a non-empty one (a device that never set a team can't wipe the cloud team), both orders
  for (const swap of [false, true]) {
    const withTeam = D(1000, s => { s.team = [7, 16]; }), noTeam = D(2000, () => {});
    const m = swap ? g('mergeProgress')(withTeam, noTeam) : g('mergeProgress')(noTeam, withTeam);
    if (m.saves[v].team.join() !== '7,16') fail('empty team wiped a non-empty one' + (swap ? ' (swapped)' : ''));
  }

  if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
  console.log('sync state OK: only synced progress and the sync login are stored; map prefs sync; merge keeps both sides');
})().catch(e => { console.error(e); process.exit(1); });
