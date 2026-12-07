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
  let arrived = 0, arrBack = 0, n = 0, linked = 0, twoWay = 0, back = 0, edges = 0;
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
        // the tile it puts you on is on the map it opens, and that map's own way back is right there (this is the check
        // that a Viridian Forest gate lands on the right end of Route 2, not on some other door)
        if (e.map) {
          const dm = all[e.loc].find(x => x.map === e.map);
          if (e.ax == null || e.ay == null) fail(`${lid} ${m.map} -> ${e.to}: no arrival tile`);
          else if (!(e.ax >= 0 && e.ay >= 0 && e.ax < dm.w && e.ay < dm.h)) fail(`${lid} ${m.map} -> ${e.to}: arrival ${e.ax},${e.ay} is off ${e.map}`);
          else {
            arrived++;
            if (dm.exits.some(x => x.map === m.map && Math.abs(x.x - e.ax) + Math.abs(x.y - e.ay) <= 2)) arrBack++;
            // a door lands you on a door of the next map (which may lead on elsewhere: the game's own stairs and holes pair up oddly)
            else if (e.side === 'door' && !dm.doors.some(([x, y]) => Math.abs(x - e.ax) + Math.abs(y - e.ay) <= 1) && dm.doors.length) fail(`${lid} ${m.map} -> ${e.to}: lands at ${e.ax},${e.ay} on ${e.map}, which has no door there`);
            // (an edge with no edge back is a ledge you can only hop down, or a cliff: left alone)
          }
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
    const t = decodeURIComponent(exitHref(e, m.map).split('/').pop());
    app.ctx.location.hash = `#/spot/${e.loc}/${encodeURIComponent(t)}`;
    await renderSpot(e.loc, t);
    const h = app.view.innerHTML || '', bk = all[e.loc].find(x => x.map === e.map).exits.some(x => x.map === m.map);
    if ((h.match(/<svg class="spotmap"/g) || []).length !== 1) fail(`${lid} ${m.map} -> ${e.to}: opens ${(h.match(/<svg class="spotmap"/g) || []).length} maps, not 1`);
    if ((bk || e.ax != null) && !h.includes('class="spotpulse"')) fail(`${lid} ${m.map} -> ${e.to}: the arrival isn't circled`);
    const cx = e.ax * 8 + 4, cy = e.ay * 8 + 4;
    if (e.ax != null && !new RegExp(`<circle cx="${cx}" cy="${cy}" r="13"[^>]*spotpulse`).test(h)) fail(`${lid} ${m.map} -> ${e.to}: circle isn't on the arrival tile ${e.ax},${e.ay}`);
  }
  if (all['viridian-forest']) {  // Nate's case: the forest's two gates open the two ends of Route 2
    const f = all['viridian-forest'].find(m => m.map === 'ViridianForest');
    const r = e => f.exits.find(x => x.y === e);
    const ys = f.exits.map(e => [e.map, e.ax, e.ay]);
    if (!f.exits.every(e => e.map === 'Route2')) fail('Viridian Forest gates must open the Route 2 map, got ' + JSON.stringify(ys));
    else if (f.exits.length !== 2 || Math.abs(f.exits[0].ay - f.exits[1].ay) < 20) fail('the two gates must land at different ends of Route 2: ' + JSON.stringify(ys));
  }
  console.log(`${arrived} arrivals checked, ${arrBack} land on the way back.`);
  console.log(`${n} exits (${edges} map edges), ${linked} open a drawn map; ${back}/${twoWay} of those have a way back`);
  if (back < twoWay * 0.85) fail(`only ${back}/${twoWay} linked exits have a way back`);
  if (linked < n * 0.5) fail(`only ${linked}/${n} exits open a map`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('every way in and out is labelled and opens where it leads');
})();
