'use strict';
// World map: the outdoor maps joined into one map of the region (data/worldmap.json, from scripts/worldmap.py).
// Every connection between two joined maps must line up exactly (the neighbour sits right beyond the edge, at the
// connection's offset), no two maps may overlap, every route and town is on the map or pinned, every pin can be tapped
// (on the map and not in a wall, apart from the others), and the page and progress shading work.
// Quirks in the game's own data are named in tests/world_map_allow.json (edge pairs that can't both line up, map pairs
// that overlap), each with the reason; anything not named there fails.
// Run: node tests/world_map.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const ALLOW = JSON.parse(fs.readFileSync(path.join(__dirname, 'world_map_allow.json'), 'utf8'));
const fails = [];
const fail = m => fails.push(m);
const pair = (a, b) => [a, b].sort().join('|');
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get;
  const W = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'worldmap.json'), 'utf8'));
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'), drawn = {}, outside = {};
  for (const f of fs.readdirSync(dir)) for (const m of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps) { drawn[m.map] = { ...m, loc: f.slice(0, -5) }; if (m.where === 'Outside') outside[f.slice(0, -5)] = m.map; }
  if (!W.regions?.length) fail('no regions');
  const notOn = new Set((ALLOW.notOnMap || []).map(e => e.loc));
  const allowMiss = new Set((ALLOW.edges || []).map(e => pair(...e.maps))), allowOver = new Set((ALLOW.overlaps || []).map(e => pair(...e.maps)));
  const usedMiss = new Set(), usedOver = new Set();
  let edges = 0, maps = 0, pins = 0;
  const onMap = new Set(), pinned = new Set();
  for (const reg of W.regions) {
    const at = {}, cover = new Map(), over = {};
    for (const m of reg.maps) {
      maps++; at[m.map] = m; onMap.add(m.loc);
      if (!state.locations[m.loc]) fail(`${reg.name} ${m.map}: unknown place ${m.loc}`);
      if (m.tiles.length !== m.w * m.h) fail(`${reg.name} ${m.map}: ${m.tiles.length} tiles for ${m.w}x${m.h}`);
      if (m.x < 0 || m.y < 0 || m.x + m.w > reg.w || m.y + m.h > reg.h) fail(`${reg.name} ${m.map}: outside the region`);
      // tapping it opens a drawn place map of the same place (its own, or the place's outdoor map), if the place has one
      if (m.open && drawn[m.open]?.loc !== m.loc) fail(`${reg.name} ${m.map}: opens ${m.open}, which isn't a drawn map of ${m.loc}`);
      if (!m.open && outside[m.loc]) fail(`${reg.name} ${m.map}: ${m.loc} has a drawn outdoor map but this opens none`);
      if (drawn[m.map] && drawn[m.map].tiles !== m.tiles) fail(`${reg.name} ${m.map}: tiles differ from its place map`);
      for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) {
        const k = y * reg.w + x;
        if (m.tiles[(y - m.y) * m.w + x - m.x] === ' ') continue;  // (the rest of a split route's box is blank)
        if (cover.has(k)) { const p = pair(cover.get(k), m.map); over[p] = (over[p] || 0) + 1; } else cover.set(k, m.map);
      }
    }
    for (const [p, n] of Object.entries(over)) { if (allowOver.has(p)) usedOver.add(p); else fail(`${reg.name}: ${p.replace('|', ' and ')} overlap by ${n} tiles`); }
    // every connection lines up exactly: the neighbour sits right beyond the edge, at the offset
    for (const [a, side, b, off] of reg.edges) {
      edges++;
      const A = at[a], B = at[b];
      if (!A || !B) { fail(`${reg.name}: connection ${a} -> ${b} names a map that isn't here`); continue; }
      const want = { right: [A.x + A.w, A.y + off], left: [A.x - B.w, A.y + off], down: [A.x + off, A.y + A.h], up: [A.x + off, A.y - B.h] }[side];
      if (B.x !== want[0] || B.y !== want[1]) {
        const p = pair(a, b);
        if (allowMiss.has(p)) usedMiss.add(p); else fail(`${reg.name}: ${a} -> ${side} -> ${b} is off by ${B.x - want[0]},${B.y - want[1]} tiles`);
      }
    }
    // pins: tappable and on the map
    const tile = (x, y) => { const at = m => x >= m.x && y >= m.y && x < m.x + m.w && y < m.y + m.h; const m = reg.maps.find(m => at(m) && m.tiles[(y - m.y) * m.w + x - m.x] !== ' ') || reg.maps.find(at); return m ? m.tiles[(y - m.y) * m.w + x - m.x] : null; };
    reg.pins.forEach((p, i) => {
      pins++; pinned.add(p.loc);
      if (!state.locations[p.loc]) fail(`${reg.name}: pin for unknown place ${p.loc}`);
      if (!(p.x >= 0 && p.y >= 0 && p.x < reg.w && p.y < reg.h)) fail(`${reg.name}: pin for ${p.loc} is off the map`);
      else if (!tile(p.x, p.y)) fail(`${reg.name}: pin for ${p.loc} at ${p.x},${p.y} is on blank space`);
      else if (p.by === 'town map' && tile(p.x, p.y) === '#') fail(`${reg.name}: pin for ${p.loc} at ${p.x},${p.y} is on a wall or tree`);
      for (const q of reg.pins.slice(i + 1)) if (Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) < 3) fail(`${reg.name}: pins for ${p.loc} and ${q.loc} sit on top of each other`);
      const hit = g('worldHit')(reg, p.x + .5, p.y + .5, 1.5);
      if (hit?.loc !== p.loc) fail(`${reg.name}: tapping the ${p.loc} pin opens ${hit?.loc}`);
    });
    // tapping the middle of a map (away from pins) opens its place
    for (const m of reg.maps) {
      let tx = m.x + m.w / 2, ty = m.y + m.h / 2;
      if (m.own) {  // one area of a split route: a tile it owns
        const own = [...m.tiles].map((c, i) => c === ' ' ? null : i).filter(i => i != null), i = own[Math.floor(own.length / 2)];
        tx = m.x + (i % m.w) + .5; ty = m.y + Math.floor(i / m.w) + .5;
      }
      const hit = g('worldHit')(reg, tx, ty, 0);
      if (hit?.loc !== m.loc) fail(`${reg.name} ${m.map}: tapping it opens ${hit?.loc}`);
    }
  }
  for (const p of allowMiss) if (!usedMiss.has(p)) fail(`allow-list names edge ${p}, which lines up now: remove it`);
  for (const p of allowOver) if (!usedOver.has(p)) fail(`allow-list names overlap ${p}, which doesn't overlap now: remove it`);
  // every route, town and city (and every place with a drawn outdoor map) is on the world map or pinned
  const missing = [...(state.index.map(l => l.id))].filter(l => (/^(route-\d+|.*-(town|city))$/.test(l) || outside[l]) && !onMap.has(l) && !pinned.has(l));
  for (const l of missing) if (!notOn.has(l)) fail(`${state.locations[l].name} (${l}) is not on the world map`);
  for (const l of notOn) if (!missing.includes(l)) fail(`allow-list says ${l} is off the map, but it is on it: remove it`);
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
  // the card for a tapped place links to its page and its drawn map
  const panel = g('worldPanel'), m0 = W.regions[0].maps.find(m => m.open);
  const h = panel({ loc: m0.loc, map: m0.open });
  if (!h.includes(`href="#/loc/${m0.loc}"`) || !h.includes(`href="#/spot/${m0.loc}/${encodeURIComponent('map:' + m0.open)}"`)) fail('tapped place card is missing its links');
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
  s.here = state.index[0].id;
  const lastOn = [...onMap].filter(l => app.stageOf(l) > 0).sort((a, b) => app.stageOf(b) - app.stageOf(a))[0];
  if (lastOn && shade(lastOn).kind !== 'later' && shade(lastOn).d === 0) fail(`${lastOn}: should read "later in the story" at the start`);
  console.log(`${W.regions.length} region(s): ${W.regions.map(r => `${r.name} ${r.maps.length} maps ${r.w}x${r.h}`).join(', ')}; ${edges} connections checked; ${pins} pins; ${usedMiss.size} edge and ${usedOver.size} overlap quirks allowed`);
  if (!edges) fail('no connections checked');
  if (fails.length) { console.error(fails.slice(0, 40).join('\n') + (fails.length > 40 ? `\n…and ${fails.length - 40} more` : '')); console.error(`${fails.length} failure(s)`); process.exit(1); }
  console.log('world map: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
