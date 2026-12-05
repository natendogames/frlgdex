'use strict';
// "Show on map": areas you can't reach on a first visit are hatched and labelled with what they need, a "First visit
// only" switch hides them and what's in them, and a dotted route line runs from the way in to the way on with a spur
// to each first-visit thing. Checks every drawn map against its place's data.
// Run: node tests/map_zones.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [], fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get, renderSpot = g('renderSpot');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps');
  let total = 0, off = 0; const offs = [];
  let maps = 0, zoned = 0, routed = 0, spurs = 0;
  for (const f of fs.readdirSync(dir)) {
    const lid = f.slice(0, -5), ms = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps, loc = state.locations[lid];
    for (const m of ms) {
      maps++;
      const at = `${lid} ${m.map}`, inb = (p) => p[0] >= 0 && p[1] >= 0 && p[0] < m.w && p[1] < m.h;
      if (m.zones) {
        zoned++;
        const z = m.zones;
        if (z.t.length !== m.w * m.h) fail(`${at}: zone tiles ${z.t.length} != ${m.w * m.h}`);
        if (!z.n.length || z.n.some(n => !n[0] || !n[1])) fail(`${at}: a zone has no label`);
        const used = new Set(z.t.replace(/\./g, ''));
        if (!used.size) fail(`${at}: zones but nothing hatched`);
        if (z.l.some(l => !inb(l) || !z.n[l[2]])) fail(`${at}: bad zone label`);
        // a thing sitting in a hatched area must be marked come back later (the key and list agree with the map)
        for (const [kind, list] of [['items', loc.items], ['gifts', loc.gifts || []]])  // (trainers in water battle you from the edge)
          for (const t of m[kind] || []) {
            const c = z.t[t.y * m.w + t.x];
            if (c === '.') continue;
            const x = list.find(q => q.id === t.id);
            if (x && !x.later && !t.later) fail(`${at}: ${kind} ${t.id} stands in a hatched area (${z.n[SPOT_I(c)][0]}) but is listed as first visit`);
          }
      }
      if (m.route) {
        routed++;
        for (const r of m.route) {
          if (!r.main.length || r.main.some(p => !inb(p))) fail(`${at}: bad route`);
          for (const sp of r.spurs) { spurs++; if (sp.some(p => !inb(p))) fail(`${at}: bad spur`); }
        }
        // every first-visit thing placed on the map has a spur or sits on the route
        const lines = m.route.flatMap(r => [r.main, ...r.spurs]);
        const near = (t) => lines.some(l => l.some((p, i) => { const q = l[i + 1] || p; const x0 = Math.min(p[0], q[0]) - 1, x1 = Math.max(p[0], q[0]) + 1, y0 = Math.min(p[1], q[1]) - 1, y1 = Math.max(p[1], q[1]) + 1; return t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1; }));
        for (const kind of ['items', 'trainers', 'gifts']) for (const t of m[kind] || []) {
          if (t.later || !m.route.length) continue;
          if (m.zones && m.zones.t[t.y * m.w + t.x] !== '.') continue;
          total++;
          if (!near(t)) { off++; offs.push(`${at}: ${kind} ${t.id} at ${t.x},${t.y}`); }
        }
      }
    }
    // the page: hatch + labels, switch hides the later things, route line drawn
    app.ctx.localStorage?.removeItem?.('spot-first');
    app.ctx.location.hash = `#/spot/${lid}/all`;
    await renderSpot(lid, 'all');
    const h = app.view.innerHTML || '';
    const hasZ = ms.some(m => m.zones), hasR = ms.some(m => m.route);
    if (hasZ && !h.includes('class="spotzone"')) fail(`${lid}: no hatched areas on the page`);
    if (hasZ && !h.includes('sp-later')) fail(`${lid}: no hatch pattern`);
    if (ms.some(m => (m.route || []).some(r => r.main.length > 1)) && !h.includes('class="spotroute"')) fail(`${lid}: no route line on the page`);
    if ((hasZ || hasR) && !h.includes('data-spotopt="first"')) fail(`${lid}: no First visit only switch`);
  }
  // First visit only: hatched areas fogged, come-back-later markers gone
  // a place with hatched areas and a come-back-later item on a map
  const lid = fs.readdirSync(dir).map(f => f.slice(0, -5)).find(l => JSON.parse(fs.readFileSync(path.join(dir, l + '.json'), 'utf8')).maps.some(m => m.zones) && (state.locations[l].items || []).some(i => i.later && i.map));
  app.ctx.localStorage.setItem('spot-first', '1');
  app.ctx.location.hash = `#/spot/${lid}/all`;
  await renderSpot(lid, 'all');
  let h = app.view.innerHTML || '';
  if (h.includes('class="spotzonelbl"')) fail('First visit only still shows zone labels');
  if (!h.includes('var(--map-fog)')) fail('First visit only does not fog the hatched areas');
  const loc = state.locations[lid], later = (loc.items || []).filter(i => i.later && i.map);
  for (const i of later) if (h.includes(`href="#/spot/${lid}/${encodeURIComponent(i.id)}"><title>`)) fail(`First visit only still draws ${i.name}`);
  app.ctx.localStorage.setItem('spot-first', '0');
  await renderSpot(lid, 'all');
  h = app.view.innerHTML || '';
  if (!h.includes('class="spotzonelbl"')) fail('zone labels missing with the switch off');
  console.log(`${maps} maps, ${zoned} with come-back-later areas, ${routed} with a route line (${spurs} spurs)`);
  // a few things sit behind puzzles the walk can't solve (gym switches, Shoal Cave's tides): allow 5%
  console.log(`${total - off}/${total} first-visit things are on or beside the route line`);
  if (off > total * 0.05) { offs.slice(0, 25).forEach(fail); fail(`${off}/${total} things are off the route line`); }
  if (zoned < 20) fail(`only ${zoned} maps have hatched areas`);
  if (routed < maps * 0.5) fail(`only ${routed}/${maps} maps have a route`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('hatched areas, switch and route line all check out');
})();
function SPOT_I(c) { return 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(c); }
