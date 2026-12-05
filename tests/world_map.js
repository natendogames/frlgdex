'use strict';
// World map: the outdoor maps joined into one map of the region (data/worldmap.json, from scripts/worldmap.py).
// Checks the layout against the place maps' own exits (walk off an edge and you land on the map it says), that every
// route and town is on it or pinned, that tapping finds the right place, and that the page and progress shading work.
// Run: node tests/world_map.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
const loops = [];  // edges where a loop of connections doesn't close exactly (the game's own data isn't one consistent grid)
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get;
  const W = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'worldmap.json'), 'utf8'));
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'), drawn = {};
  for (const f of fs.readdirSync(dir)) for (const m of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps) drawn[m.map] = { ...m, loc: f.slice(0, -5) };
  if (!W.regions?.length) fail('no regions');
  const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  let edges = 0, maps = 0, pins = 0;
  const onMap = new Set();
  for (const reg of W.regions) {
    const at = {}, cover = new Map();
    for (const m of reg.maps) {
      maps++; at[m.map] = m; onMap.add(m.loc);
      if (!state.locations[m.loc]) fail(`${reg.name} ${m.map}: unknown place ${m.loc}`);
      if (m.tiles.length !== m.w * m.h) fail(`${reg.name} ${m.map}: ${m.tiles.length} tiles for ${m.w}x${m.h}`);
      if (m.x < 0 || m.y < 0 || m.x + m.w > reg.w || m.y + m.h > reg.h) fail(`${reg.name} ${m.map}: outside the region`);
      if (!drawn[m.map] || drawn[m.map].loc !== m.loc) fail(`${reg.name} ${m.map}: no place map to open for it`);
      else if (drawn[m.map].tiles !== m.tiles) fail(`${reg.name} ${m.map}: tiles differ from its place map`);
      for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) cover.set(y * reg.w + x, (cover.get(y * reg.w + x) || 0) + 1);
    }
    const over = [...cover.values()].filter(n => n > 1).length;
    if (over > cover.size * 0.005) fail(`${reg.name}: ${over} tiles drawn twice (maps overlap)`);
    // every map edge exit from a joined map lands on the joined map it names, right where you'd walk off
    for (const m of reg.maps) for (const e of drawn[m.map]?.exits || []) {
      if (!STEP[e.side] || !e.map) continue;
      const b = at[e.map];
      if (!b) { if (drawn[e.map]?.where === 'Outside' && e.loc !== m.loc) fail(`${reg.name} ${m.map}: the edge to ${e.to} leads to ${e.map}, which isn't joined in`); continue; }
      edges++;
      const x = m.x + e.x + STEP[e.side][0], y = m.y + e.y + STEP[e.side][1];
      if (!(x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h)) loops.push(`${reg.name} ${m.map}: walking off the ${e.side} edge at ${e.x},${e.y} misses ${e.map}`);
    }
    for (const p of reg.pins || []) {
      pins++;
      if (!state.locations[p.loc]) fail(`${reg.name}: pin for unknown place ${p.loc}`);
      if (!(p.x >= 0 && p.y >= 0 && p.x < reg.w && p.y < reg.h)) fail(`${reg.name}: pin for ${p.loc} is off the map`);
      onMap.add(p.loc);
      const hit = g('worldHit')(reg, p.x + .5, p.y + .5, 0.6);
      if (hit?.loc !== p.loc && !(reg.pins.some(q => q !== p && q.x === p.x && q.y === p.y))) fail(`${reg.name}: tapping the ${p.loc} pin opens ${hit?.loc}`);
    }
    // tapping the middle of a map (away from pins) opens its place
    for (const m of reg.maps) {
      const hit = g('worldHit')(reg, m.x + m.w / 2, m.y + m.h / 2, 0);
      if (hit?.loc !== m.loc) fail(`${reg.name} ${m.map}: tapping it opens ${hit?.loc}`);
    }
  }
  // every route, town and city is on the world map or pinned
  for (const l of state.index) if (/^(route-\d+|.*-(town|city))$/.test(l.id) && !onMap.has(l.id)) fail(`${l.name} is not on the world map`);
  // the page: region chips (if more than one), the canvas, and a link to every place on it
  const renderWorld = g('renderWorld');
  state.worldMap = W;
  for (const reg of W.regions) {
    app.ctx.location.hash = '#/world/' + encodeURIComponent(reg.name);
    renderWorld(reg.name);
    const h = app.view.innerHTML || '';
    if (!h.includes('<canvas class="worldmap"')) fail(`${reg.name}: no map drawn`);
    if (W.regions.length > 1 && (h.match(/href="#\/world\//g) || []).length !== W.regions.length) fail(`${reg.name}: region chips missing`);
    for (const l of new Set(reg.maps.map(m => m.loc))) if (!h.includes(`href="#/loc/${l}"`)) fail(`${reg.name}: no link to ${l}`);
  }
  // the card for a tapped place links to its page and its drawn map; the pins' places too
  const panel = g('worldPanel'), reg0 = W.regions[0], m0 = reg0.maps[0];
  let h = panel({ loc: m0.loc, map: m0.map });
  if (!h.includes(`href="#/loc/${m0.loc}"`) || !h.includes(`href="#/spot/${m0.loc}/${encodeURIComponent('map:' + m0.map)}"`)) fail('tapped place card is missing its links');
  // progress shading: tick everything in a place and it reads done; places later in the story read later
  const shade = g('worldShade'), s = app.cur(), lid = m0.loc, loc = state.locations[lid];
  const before = shade(lid);
  for (const i of loc.items) s.checks[`${lid}:item:${i.id}`] = true;
  for (const t of loc.trainers || []) s.checks[app.trainerKey(lid, t)] = true;
  for (const gf of loc.gifts || []) s.checks[`${lid}:gift:${gf.id}`] = true;
  for (const e of loc.encounters) s.caught[e.dex] = true;
  const after = shade(lid), st = g('locStats')(loc);
  if (st.done === st.total && after.kind !== 'done') fail(`${lid}: everything ticked but shade is ${after.kind}`);
  if (after.d <= before.d) fail(`${lid}: ticking things doesn't change the shading`);
  const last = state.index[state.index.length - 1].id, firstLoc = state.index[0].id;
  s.here = firstLoc;
  const lastOn = [...onMap].filter(l => app.stageOf(l) > 0).sort((a, b) => app.stageOf(b) - app.stageOf(a))[0];
  if (lastOn && shade(lastOn).kind !== 'later' && shade(lastOn).d === 0) fail(`${lastOn}: should read "later in the story" at the start`);
  console.log(`${W.regions.length} region(s): ${W.regions.map(r => `${r.name} ${r.maps.length} maps ${r.w}x${r.h}`).join(', ')}; ${edges} joined edges checked; ${pins} pins`);
  if (!edges) fail('no joined edges checked');
  // the game's connections around a loop (Kanto's Routes 9-12) don't add up exactly: a few such edges are fine, many mean the layout is wrong
  if (loops.length > edges * 0.12) { loops.forEach(fail); fail(`${loops.length} of ${edges} joined edges miss their neighbour`); } else if (loops.length) console.log(`${loops.length} of ${edges} edges close a loop of connections off by a few tiles`);
  if (fails.length) { console.error(fails.slice(0, 40).join('\n') + (fails.length > 40 ? `\n…and ${fails.length - 40} more` : '')); console.error(`${fails.length} failure(s)`); process.exit(1); }
  console.log('world map: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
