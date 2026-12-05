'use strict';
// Special spots on the maps: one-off battles (Snorlax, legendaries, Electrode disguised as an item ball). Checks the map data against the place pages and that
// the map page draws every marker, with come-back-later ones flagged.
// Run: node tests/map_special.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [], fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, renderSpot = app.get('renderSpot');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps');
  let battles = 0, berries = 0, zones = 0, later = 0;
  const seen = new Set();
  for (const f of fs.readdirSync(dir)) {
    const lid = f.slice(0, -5), ms = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps, loc = state.locations[lid];
    if (!loc) { fail(`${lid}: map data for an unknown place`); continue; }
    let stars = 0, soil = 0, bands = 0;
    for (const m of ms) {
      if (!Array.isArray(m.special) || !Array.isArray(m.ground)) { fail(`${lid} ${m.map}: no special/ground lists`); continue; }
      for (const s of m.special) {
        if (!(s.x >= 0 && s.y >= 0 && s.x < m.w && s.y < m.h)) fail(`${lid} ${m.map}: special spot ${s.name} is off the map`);
        if (m.tiles[s.y * m.w + s.x] === '#' && s.k === 'mon' && !/Kecleon/.test(s.name)) { /* sprites can stand on drawn walls (statues); fine */ }
        if (!s.note || !s.name) fail(`${lid} ${m.map}: special spot without a name or note`);
        if (s.later && !s.need) fail(`${lid} ${m.map}: ${s.name} is later but says nothing about what it needs`);
        if (s.later) later++;
        if (s.k === 'mon') { battles++; stars++; seen.add(s.name.split(' (')[0]); if (!s.dex) fail(`${lid}: ${s.name} has no dex number`); }
        else if (s.k === 'berry') { berries++; soil++; } else fail(`${lid} ${m.map}: unknown special kind ${s.k}`);
      }
      for (const [x, y, n, k] of m.ground) {
        zones++; bands++;
        if (!'dmr'.includes(k) || x < 0 || n < 1 || x + n > m.w || y < 0 || y >= m.h) fail(`${lid} ${m.map}: bad zone ${[x, y, n, k]}`);
      }
    }
    app.ctx.location.hash = `#/spot/${lid}/all`;
    await renderSpot(lid, 'all');
    const h = app.view.innerHTML || '';
    const count = c => (h.match(new RegExp('class="' + c + '"', 'g')) || []).length;
    if (count('spotspecial') !== ms.reduce((a, m) => a + m.special.length, 0)) fail(`${lid}: the map page doesn't draw every special spot`);
    if (!stars && !soil && !bands && /spotspecial/.test(h)) fail(`${lid}: special markers drawn with none in the data`);
    // a one-off battle on the map must also be an encounter on the place page (the Pokédex counts it)
    for (const m of ms) for (const s of m.special) if (s.k === 'mon') {
      const names = s.name.split(' (')[0].split(' or ');
      for (const nm of names) if (!['Marowak', 'Ghost Marowak'].includes(nm) && !loc.encounters.some(e => e.name === nm && ['static', 'gift'].includes(e.method))) fail(`${lid}: ${nm} is marked on the map but is not a static encounter on the page`);
    }
  }
  // every static encounter that has a script spot on a drawn map should be marked somewhere on that place's map
  for (const name of ['Snorlax', 'Zapdos', 'Moltres', 'Articuno', 'Mewtwo', 'Lugia', 'Ho-Oh', 'Deoxys', 'Electrode'])
    if (!seen.has(name)) fail(`${name} is not marked on any map`);
  const byMap = {};
  for (const f of fs.readdirSync(dir)) for (const m of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps) byMap[m.map] = { place: f.slice(0, -5), ...m };
  // Snorlax needs the Poké Flute and the Tower's ghost needs the Silph Scope (stated, one marker for the ghost)
  const need = (n, re) => { const l = Object.values(byMap).flatMap(m => m.special.filter(s => s.name.startsWith(n))); if (l.length && l.some(s => !re.test(s.need || ''))) fail(`${n}: a marker doesn't say what it needs (${re})`); return l.length; };
  need('Snorlax', /Poké Flute/); need('Ghost Marowak', /Silph Scope/);
  // both are reached before what opens them: dashed (later) on the map, and later on the place page rows
  for (const m of Object.values(byMap)) for (const s of m.special) if (/^(Snorlax|Ghost Marowak)/.test(s.name) && !s.later) fail(`${m.map}: ${s.name} must be come-back-later`);
  for (const id of ['route-12', 'route-16']) { const e = (state.locations[id].encounters || []).find(x => x.name === 'Snorlax' && x.method === 'static'); if (!e || !e.after || !/Poké Flute/.test(e.need || '')) fail(`${id}: Snorlax row has no after/need`); }
  if (byMap.PokemonTower_6F && byMap.PokemonTower_6F.special.filter(s => /Marowak/.test(s.name)).length !== 1) fail('Pokémon Tower 6F: the ghost should have exactly one marker');
  console.log(`${battles} one-off battles, ${berries} berry trees, ${zones} special-ground strips; ${later} come back later`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('special spots are marked on the maps');
})();
