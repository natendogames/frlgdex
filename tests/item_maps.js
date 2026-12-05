'use strict';
// "Show on map": every item has a drawn map with its tile marked (data/itemmaps, from scripts/mapdraw.py), every item
// row links to it, and the map page renders for every item.
// Run: node tests/item_maps.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get;
  const renderSpot = g('renderSpot');
  let placed = 0, total = 0;
  for (const l of state.index) for (const t of state.locations[l.id].trainers || []) { total++; if (t.map) placed++; }
  console.log(`${placed}/${total} trainers placed on a map (the rest appear by script, not as a standing trainer)`);
  if (placed < total * 0.9) fail(`only ${placed}/${total} trainers placed`);
  let checked = 0;
  for (const l of state.index) {
    const loc = state.locations[l.id];
    if (!loc.items.length) continue;
    const f = path.join(__dirname, '..', 'data', 'itemmaps', l.id + '.json');
    const d = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { maps: [] };
    for (const it of loc.items) {
      checked++;
      if (!it.map) { fail(`${l.id}: ${it.name} has no map`); continue; }
      const m = d.maps.find(m => m.items.some(i => i.id === it.id));
      if (!m) { fail(`${l.id}: ${it.name} is not on any drawn map`); continue; }
      const t = m.items.find(i => i.id === it.id);
      // numbered in the order you come across them, first-visit things before "come back later" ones
      if (!!t.later !== !!it.later) fail(`${l.id}: ${it.name} later flag differs on the map`);
      if (!it.later && m.items.some(i => i.later && i.o < t.o)) fail(`${l.id}: ${it.name} is numbered after a come-back-later item`);
      if (m.tiles.length !== m.w * m.h) fail(`${l.id} ${m.map}: tiles ${m.tiles.length} != ${m.w}x${m.h}`);
      if (!(t.x >= 0 && t.y >= 0 && t.x < m.w && t.y < m.h)) fail(`${l.id}: ${it.name} at ${t.x},${t.y} is off the ${m.w}x${m.h} map`);
      if (t.hidden !== it.hidden) fail(`${l.id}: ${it.name} hidden flag differs on the map`);
      app.ctx.location.hash = `#/spot/${l.id}/${encodeURIComponent(it.id)}`;
      await renderSpot(l.id, it.id);
      const h = app.view.innerHTML || '';
      if (!h.includes('class="spotpulse"') || !h.includes(it.name.replace(/&/g, '&amp;'))) fail(`${l.id}: map page for ${it.name} has no marker`);
    }
    for (const t of loc.trainers || []) {
      if (!t.map) continue;
      checked++;
      const m = d.maps.find(m => (m.trainers || []).some(x => x.id === t.id)), x = m && m.trainers.find(x => x.id === t.id);
      if (!x || !(x.x >= 0 && x.y >= 0 && x.x < m.w && x.y < m.h)) { fail(`${l.id}: trainer ${t.name} marked map but not placed`); continue; }
      app.ctx.location.hash = `#/spot/${l.id}/${encodeURIComponent('trainer:' + t.id)}`;
      await renderSpot(l.id, 'trainer:' + t.id);
      if (!(app.view.innerHTML || '').includes('class="spotpulse"')) fail(`${l.id}: map page for trainer ${t.name} has no marker`);
    }
    if (d.maps.length) {
      if (!loc.mapCount) fail(`${l.id}: has maps but no Map button`);
      app.ctx.location.hash = `#/spot/${l.id}/all`; await renderSpot(l.id, 'all');
      const h = app.view.innerHTML || '';
      if ((h.match(/<svg class="spotmap"/g) || []).length !== d.maps.length) fail(`${l.id}: whole map shows ${(h.match(/<svg class="spotmap"/g) || []).length} of ${d.maps.length} maps`);
    }
    app.ctx.location.hash = `#/loc/${l.id}`; app.route();
    const h = app.view.innerHTML || '';
    for (const it of loc.items) if (!it.later && !h.includes(`#/spot/${l.id}/${encodeURIComponent(it.id)}"`)) fail(`${l.id}: no Show on map button for ${it.name}`);
    for (const t of loc.trainers || []) if (t.map && !t.later && !h.includes(`#/spot/${l.id}/${encodeURIComponent('trainer:' + t.id)}"`)) fail(`${l.id}: no Show on map button for trainer ${t.name}`);
    if (loc.mapCount && !h.includes(`#/spot/${l.id}/all"`)) fail(`${l.id}: no Map button on the page`);
    for (const g of loc.gifts || []) if (g.map && h.includes(`data-key="${l.id}:gift:${g.id}"`) && !h.includes(`#/spot/${l.id}/${encodeURIComponent('gift:' + g.id)}"`)) fail(`${l.id}: no Show on map button for gift ${g.name}`);
    // the page lists things in the map's order, with the map's labels: within each section, map by map, labels rising
    const mo = {};
    for (const it of loc.items) mo[`${l.id}:item:${it.id}`] = it;
    for (const g of loc.gifts || []) mo[`${l.id}:gift:${g.id}`] = g;
    for (const t of loc.trainers || []) mo[app.get('trainerKey')(l.id, t)] = t;
    for (const sec of h.split(/<h2[ >]/)) {
      let prev = null;  // (a thing not on any map goes at the end of its area)
      for (const m of sec.matchAll(/data-key="([^"]+)"[^]*?(?:<b class="spotnum(?: trainer)?">([^<]*)<\/b>|(?=data-key=)|$)/g)) {
        const x = mo[m[1]];
        if (!x) continue;
        if (x.lbl && m[2] !== x.lbl) fail(`${l.id}: ${x.name} shows label ${m[2] || 'none'} on the page but ${x.lbl} on the map`);
        if (!x.mo) continue;
        if (prev && (x.mo[0] < prev[0] || (x.mo[0] === prev[0] && x.mo[1] < prev[1]))) fail(`${l.id}: ${x.name} (${x.lbl}) is listed out of map order`);
        prev = x.mo;
      }
    }
  }
  // a found item disappears from the map, but stays when you open its own page
  { const l = state.index.find(x => state.locations[x.id].items.length > 1), loc = state.locations[l.id], [a, b] = loc.items;
    const s = app.cur(); s.checks[`${l.id}:item:${a.id}`] = true;
    app.ctx.location.hash = `#/spot/${l.id}/all`; await renderSpot(l.id, 'all');
    if ((app.view.innerHTML || '').includes(`#/spot/${l.id}/${encodeURIComponent(a.id)}"`)) fail(`${l.id}: found ${a.name} still shows on the map`);
    app.ctx.location.hash = `#/spot/${l.id}/${encodeURIComponent(a.id)}`; await renderSpot(l.id, a.id);
    if (!(app.view.innerHTML || '').includes('class="spotpulse"')) fail(`${l.id}: opening found ${a.name} shows no marker`);
    delete s.checks[`${l.id}:item:${a.id}`]; }
  // a beaten trainer's card draws folded; one still to fight stays open
  { const tk = app.get('trainerKey'), l = state.index.find(x => (state.locations[x.id].trainers || []).filter(t => !t.later).length > 1);
    const [a, b] = state.locations[l.id].trainers.filter(t => !t.later), s = app.cur();
    s.checks[tk(l.id, a)] = true;
    app.ctx.location.hash = `#/loc/${l.id}`; app.route();
    const h = app.view.innerHTML || '', card = k => (h.match(new RegExp(`<details class="card trainer[^>]*>(?=<summary><input[^>]*data-key="${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}")`)) || [''])[0];
    if (/ open>/.test(card(tk(l.id, a))) || !card(tk(l.id, a))) fail(`${l.id}: beaten trainer ${a.name} isn't folded`);
    if (!/ open>/.test(card(tk(l.id, b)))) fail(`${l.id}: trainer ${b.name} to fight isn't open`);
    delete s.checks[tk(l.id, a)]; }
  // every marker has a number or letter, and the key under the map lists it
  { const l = state.index.find(x => state.locations[x.id].mapCount && (state.locations[x.id].trainers || []).length && state.locations[x.id].items.length);
    app.ctx.location.hash = `#/spot/${l.id}/all`; await renderSpot(l.id, 'all');
    const h = app.view.innerHTML || '';
    if (!/<text[^>]*>1<\/text>/.test(h) || !/<text[^>]*>A<\/text>/.test(h)) fail(`${l.id}: map has no 1 / A labels`);
    if (!h.includes('class="spotkey"') || !h.includes('<b class="spotnum">1</b>') || !h.includes('<b class="spotnum trainer">A</b>')) fail(`${l.id}: no key under the map`); }
  // tap a trainer on the map: their full card opens right under the map (the same card as on the place page)
  { const l = state.index.find(x => (state.locations[x.id].trainers || []).some(t => t.map && !t.later)), t = state.locations[l.id].trainers.find(t => t.map && !t.later);
    app.ctx.location.hash = `#/spot/${l.id}/all`; await renderSpot(l.id, 'all');
    if (!(app.view.innerHTML || '').includes(`data-trainer="${t.id}"`)) fail(`${l.id}: trainer ${t.name} on the map can't be tapped for its card`);
    const h = g('spotPickHtml')(l.id, t);
    if (!/<details class="card trainer[^>]* open>/.test(h) || !h.includes('data-unpick') || h.includes('>Show on map<')) fail(`${l.id}: tapping ${t.name} on the map doesn't give their open card`); }
  console.log(`${checked} items checked`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('all items and placed trainers have a map');
})();
