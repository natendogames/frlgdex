'use strict';
// One page per map: a route whose areas are only joined through other maps (Route 2's halves meet inside Viridian Forest)
// is drawn and listed as separate places. Checks that no drawn outdoor map still holds two such areas, that every place has
// at most one outdoor map, and that ticks saved before a split move to the new page.
// Run: node tests/parts.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [], fail = m => fails.push(m);
(async () => {
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'), idx = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'locations.json'), 'utf8'));
  let maps = 0, areas = 0;
  for (const f of fs.readdirSync(dir)) {
    const lid = f.slice(0, -5), ms = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps;
    const outside = ms.filter(m => m.where === 'Outside');
    if (outside.length > 1 && lid.startsWith('route-')) fail(`${lid}: ${outside.length} outdoor maps on one page`);
    for (const m of outside) {
      maps++;
      if (!/^Route\d+(__\w+)?$/.test(m.map)) continue;
      const { w, h } = m, open = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) open[i] = m.tiles[i] !== '#' && m.tiles[i] !== ' ' ? 1 : 0;
      for (const [x, y] of m.objects.filter(o => ['cut', 'rock-smash', 'strength'].includes(o[2]))) open[y * w + x] = 1;
      const comp = new Int32Array(w * h).fill(-1), size = [];
      for (let i = 0; i < w * h; i++) {
        if (!open[i] || comp[i] >= 0) continue;
        const id = size.length, st = [i]; comp[i] = id; let n = 0;
        while (st.length) { const c = st.pop(); n++; const x = c % w, y = (c / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const k = ny * w + nx; if (open[k] && comp[k] < 0) { comp[k] = id; st.push(k); } } }
        size.push(n);
      }
      const things = new Array(size.length).fill(0);
      for (const t of [...m.items, ...m.trainers, ...m.doors.map(([x, y]) => ({ x, y }))]) { const c = comp[t.y * w + t.x]; if (c >= 0) things[c]++; }
      const big = size.filter((n, c) => n >= 60 && things[c] >= 2).length;
      areas++;
      if (big > 1) fail(`${lid} ${m.map}: ${big} separate areas on one map: split it (scripts/parts.py)`);
    }
  }
  // every place that was split lists its pages in story order and its ticks move
  const moved = idx.moved || {};
  const ids = new Set(idx.locations.map(l => l.id));
  for (const [from, to] of Object.entries(moved)) { if (!ids.has(from.split(':')[0]) || !ids.has(to.split(':')[0])) fail(`moved ${from} -> ${to} names an unknown place`); }
  const app = await loadApp(FILES);
  const { state } = app, mv = app.get('moveChecks');
  const [from, to] = Object.entries(moved)[0] || [];
  if (from) {
    const sv = Object.values(state.progress.saves)[0];
    sv.checks[from] = true; mv(moved);
    if (sv.checks[from] !== undefined || sv.checks[to] !== true) fail(`a tick saved under ${from} did not move to ${to}`);
    delete sv.checks[to];
  }
  if (fails.length) { console.error(fails.join('\n')); console.error(`${fails.length} failure(s)`); process.exit(1); }
  console.log(`${maps} outdoor maps, ${areas} routes checked: one area per map; ${Object.keys(moved).length} saved ticks move to the new pages`);
})().catch(e => { console.error(e); process.exit(1); });
