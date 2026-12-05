'use strict';
// "Show on map": every way in and out of a drawn map (each door and walkable map edge) is labelled with where it leads,
// and tapping it opens that map, scrolled to the way back. Checks every exit on every map against the map data.
// Run: node tests/map_exits.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get, renderSpot = g('renderSpot'), exitHref = g('spotExitHref');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'), all = {};
  for (const f of fs.readdirSync(dir)) all[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps;
  const where = {};  // map name -> place
  for (const [lid, ms] of Object.entries(all)) for (const m of ms) where[m.map] = lid;
  let n = 0, linked = 0, twoWay = 0, back = 0, edges = 0;
  for (const [lid, ms] of Object.entries(all)) {
    for (const m of ms) {
      if (!Array.isArray(m.exits)) { fail(`${lid} ${m.map}: no exits list`); continue; }
      if (m.doors.length && !m.exits.length && m.where === 'Outside') fail(`${lid} ${m.map}: doors but no labelled way out`);
      for (const e of m.exits) {
        n++;
        if (!e.to) fail(`${lid} ${m.map}: an exit at ${e.x},${e.y} has no name`);
        if (!(e.x >= 0 && e.y >= 0 && e.x < m.w && e.y < m.h)) fail(`${lid} ${m.map}: exit to ${e.to} is off the map`);
        if (e.side === 'door' && !m.doors.some(([x, y]) => Math.abs(x - e.x) + Math.abs(y - e.y) <= 1)) fail(`${lid} ${m.map}: exit to ${e.to} isn't on a door`);
        if (e.side !== 'door') { edges++; if (m.tiles[e.y * m.w + e.x] === '#') fail(`${lid} ${m.map}: edge to ${e.to} is on a wall`); }
        if (e.loc && !state.locations[e.loc]) fail(`${lid} ${m.map}: exit to ${e.to} leads to unknown place ${e.loc}`);
        if (e.map) {
          linked++;
          if (where[e.map] !== e.loc) { fail(`${lid} ${m.map}: exit to ${e.to} points at ${e.loc}/${e.map}, which isn't drawn there`); continue; }
          // the map it opens has a way back here (holes, one-way warps and ledges aside)
          twoWay++;
          if (all[e.loc].find(x => x.map === e.map).exits.some(x => x.map === m.map)) back++;
        }
        const h = exitHref(e, m.map);
        if ((e.map || (e.loc && e.loc !== lid)) && !h) fail(`${lid} ${m.map}: exit to ${e.to} has no link`);
      }
      // the map page draws a label for each, and the buttons under it
      app.ctx.location.hash = `#/spot/${lid}/all`;
      await renderSpot(lid, 'all');
    }
    const h = app.view.innerHTML || '';
    const want = ms.reduce((a, m) => a + m.exits.length, 0);
    if ((h.match(/class="spotexit"/g) || []).length !== want) fail(`${lid}: whole map shows ${(h.match(/class="spotexit"/g) || []).length} of ${want} exit labels`);
    if (want && !h.includes('class="spotexits"')) fail(`${lid}: no Ways in and out buttons`);
  }
  // following an exit opens just that map, circling the way back
  for (const [lid, ms] of Object.entries(all)) for (const m of ms) for (const e of m.exits) {
    if (!e.map) continue;
    const t = `map:${e.map}~${m.map}`;
    app.ctx.location.hash = `#/spot/${e.loc}/${encodeURIComponent(t)}`;
    await renderSpot(e.loc, t);
    const h = app.view.innerHTML || '', bk = all[e.loc].find(x => x.map === e.map).exits.some(x => x.map === m.map);
    if ((h.match(/<svg class="spotmap"/g) || []).length !== 1) fail(`${lid} ${m.map} -> ${e.to}: opens ${(h.match(/<svg class="spotmap"/g) || []).length} maps, not 1`);
    if (bk && !h.includes('class="spotpulse"')) fail(`${lid} ${m.map} -> ${e.to}: the way back isn't circled`);
  }
  console.log(`${n} exits (${edges} map edges), ${linked} open a drawn map; ${back}/${twoWay} of those have a way back`);
  if (back < twoWay * 0.9) fail(`only ${back}/${twoWay} linked exits have a way back`);
  if (linked < n * 0.5) fail(`only ${linked}/${n} exits open a map`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('every way in and out is labelled and opens where it leads');
})();
