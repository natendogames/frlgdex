'use strict';
// "Show on map" quick wins: layer chips (each kind of marker on/off), trainer sight lines, tapping grass/water/cave
// floor/rocks for the wild Pokémon there, and the Next stop card that follows the walk order.
// Run: node tests/map_layers.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get, renderSpot = g('renderSpot');
  const spotEnc = g('spotEnc'), spotSight = g('spotSight'), spotWild = g('spotWild'), spotTileKind = g('spotTileKind');
  const spotNext = g('spotNext'), spotLayerSet = g('spotLayerSet'), spotWildHtml = g('spotWildHtml'), spotStops = g('spotStops');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps'), all = {};
  for (const f of fs.readdirSync(dir)) all[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).maps;
  let encMaps = 0, sighted = 0, wildChecked = 0, stops = 0;
  for (const [lid, ms] of Object.entries(all)) {
    const loc = state.locations[lid];
    for (const m of ms) {
      // wild tiles: one per map tile, only on grass/floor/sand (land) or water
      const e = spotEnc(m);
      if (m.enc && !e) fail(`${lid} ${m.map}: enc doesn't cover the ${m.w}x${m.h} map`);
      if (e) {
        encMaps++;
        for (let i = 0; i < e.length; i++) {
          if (e[i] === '2' && !'wf'.includes(m.tiles[i])) { fail(`${lid} ${m.map}: water encounters on a ${m.tiles[i]} tile at ${i % m.w},${Math.floor(i / m.w)}`); break; }
        }
      }
      // dots are only drawn where a tap shows Pokémon
      for (const kind of ['1', '2']) if (e.includes(kind) && !spotWild(loc, m, kind).length) fail(`${lid} ${m.map}: ${kind === '1' ? 'land' : 'water'} wild tiles drawn but the place lists no Pokémon for them`);
      // every kind of wild tile on the map with Pokémon in the place's list opens a sheet that lists them
      for (const kind of ['1', '2']) {
        const i = e.indexOf(kind);
        if (i < 0) continue;
        const list = spotWild(loc, m, kind);
        if (!list.length) continue;
        if (![kind, 'rock'].includes(spotTileKind(m, i % m.w, Math.floor(i / m.w)))) fail(`${lid} ${m.map}: tile kind wrong`);
        wildChecked++;
        app.ctx.location.hash = `#/spot/${lid}/all`;
        await renderSpot(lid, 'all');
        const h = spotWildHtml(lid, `wild:${m.map}:${kind}`);
        for (const x of list) if (!h.includes(`data-key="dex:${x.dex}"`)) fail(`${lid} ${m.map}: ${x.name} missing from the ${kind === '1' ? 'land' : 'water'} sheet`);
      }
      // sight lines: within the map, never through a wall
      for (const t of m.trainers || []) {
        if (!t.see) continue;
        sighted++;
        if (!t.rays) fail(`${lid} ${m.map}: ${t.name} has no sight rays`);
        if (!/^[udlr]+$/.test(t.face || '')) fail(`${lid} ${m.map}: ${t.name} faces "${t.face}"`);
        for (const { f, n } of spotSight(m, t)) {
          if (n > t.see) fail(`${lid}: ${t.name} sees ${n} > ${t.see}`);
          const [dx, dy] = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }[f];
          for (let k = 1; k <= n; k++) if (m.tiles[(t.y + dy * k) * m.w + t.x + dx * k] === '#') fail(`${lid}: ${t.name}'s sight goes through a wall`);
        }
      }
      // walk order covers every marker once
      const st = spotStops(m), ws = st.map(([, t]) => t.w);
      stops += st.length;
      if (ws.some(w => typeof w !== 'number') || new Set(ws).size !== ws.length) fail(`${lid} ${m.map}: walk order (w) missing or repeated`);
    }
  }
  // later encounters sit under a collapsed "Come back later" with what they need
  let laterSheets = 0;
  for (const [lid, ms] of Object.entries(all)) {
    const loc = state.locations[lid];
    for (const m of ms) if (spotEnc(m).includes('2') && spotWild(loc, m, '2').some(e => ['surf', 'old-rod', 'good-rod', 'super-rod'].includes(e.method))) {
      app.ctx.location.hash = `#/spot/${lid}/all`; await renderSpot(lid, 'all');
      const h = spotWildHtml(lid, `wild:${m.map}:2`), first = state.index[0].id === lid;
      if (/class="later"/.test(h)) { laterSheets++; if (!/<details class="later"[\s\S]*Come back later/.test(h)) fail(`${lid} ${m.map}: later section lacks its heading`); }
    }
  }
  console.log(`${laterSheets} water sheets keep later encounters under Come back later`);
  // places with grass encounters show land tiles on at least one map
  let grassPlaces = 0, grassWithTiles = 0;
  for (const [lid, ms] of Object.entries(all)) {
    if (!(state.locations[lid].encounters || []).some(e => e.method === 'grass')) continue;
    grassPlaces++;
    if (ms.some(m => spotEnc(m).includes('1'))) grassWithTiles++;
  }
  console.log(`${encMaps} maps with wild tiles; ${wildChecked} wild sheets checked; ${grassWithTiles}/${grassPlaces} grass places have land tiles drawn; ${sighted} trainers with sight lines; ${stops} stops in walk order`);
  if (grassWithTiles < grassPlaces * 0.8) fail(`only ${grassWithTiles}/${grassPlaces} grass places have land tiles`);
  if (sighted < 200) fail(`only ${sighted} trainers have sight lines`);

  // layers: turning a kind off takes its markers off the map and out of the key; Show done brings found items back
  const lid = Object.keys(all).find(l => all[l].some(m => m.items.some(i => !i.hidden && !i.later) && m.items.some(i => i.hidden && !i.later) && (m.trainers || []).some(t => t.see)));
  const loc = state.locations[lid], m = all[lid].find(m => m.items.some(i => !i.hidden) && m.items.some(i => i.hidden));
  const render = async () => { app.ctx.location.hash = `#/spot/${lid}/all`; await renderSpot(lid, 'all'); return app.view.innerHTML || ''; };
  let h = await render();
  if (!h.includes('data-layer="trainers"')) fail('no layer chips');
  if (!h.includes('class="spotsight"')) fail(`${lid}: no sight lines drawn`);
  const ball = m.items.find(i => !i.hidden), hid = m.items.find(i => i.hidden);
  const has = (h, it) => h.includes(`<title>${it.name.replace(/&/g, '&amp;')}`);
  if (!has(h, ball) || !has(h, hid)) fail(`${lid}: items not drawn with every layer on`);
  spotLayerSet('items', false); h = await render();
  if (has(h, ball) || !has(h, hid)) fail(`${lid}: Items chip off should hide item balls only`);
  spotLayerSet('hidden', false); spotLayerSet('trainers', false); h = await render();
  if (has(h, hid)) fail(`${lid}: Hidden items chip off still shows hidden items`);
  if (h.includes('class="spotsight"') || /<svg class="spotmap"[\s\S]*?<\/svg>/.exec(h)?.[0].includes('map-trainer)')) fail(`${lid}: Trainers chip off still draws trainers or their sight lines`);
  if (!/<b class="spotnum trainer">/.test(h.split('class="spotkey"')[1] || '')) fail(`${lid}: hiding trainers on the map shouldn't drop them from the checklist under it`);
  for (const k of ['items', 'hidden', 'trainers']) spotLayerSet(k, true);
  const s = app.get('cur')();
  s.checks[`${lid}:item:${ball.id}`] = true; h = await render();
  if (has(h, ball)) fail(`${lid}: a found item still shows with Show done off`);
  spotLayerSet('done', true); h = await render();
  if (!has(h, ball)) fail(`${lid}: Show done doesn't bring back a found item`);
  spotLayerSet('done', false); delete s.checks[`${lid}:item:${ball.id}`];

  // Next stop: the first marker in walk order, then the next once that one's ticked off
  const n1 = spotNext(loc, all[lid], s.checks);
  if (!n1) fail(`${lid}: no next stop`);
  else {
    const first = spotStops(all[lid].find(x => spotStops(x).some(([, t]) => !t.later))).find(([, t]) => !t.later);
    if (n1.t !== first[1]) fail(`${lid}: next stop isn't the first in walk order`);
    const key = n1.kind === 'item' ? `${lid}:item:${n1.t.id}` : n1.kind === 'gift' ? `${lid}:gift:${n1.t.id}` : g('trainerKey')(lid, loc.trainers.find(x => x.id === n1.t.id));
    s.checks[key] = true;
    const n2 = spotNext(loc, all[lid], s.checks);
    if (!n2 || n2.t === n1.t) fail(`${lid}: ticking the next stop doesn't move on`);
    else if (n2.prev !== n1.t && n2.m === n1.m) fail(`${lid}: steps aren't counted from the stop before`);
    delete s.checks[key];
    h = await render();
    if (!h.includes('class="card spotnext"') || !h.includes('Show next stop')) fail(`${lid}: no Next stop card`);
  }
  console.log(`layers, sight lines and next stop checked on ${lid}`);
  if (fails.length) { console.error(fails.slice(0, 40).join('\n')); console.error(`${fails.length} problems`); process.exit(1); }
  console.log('map layers, sight lines, wild Pokémon sheets and next stop OK');
})().catch(e => { console.error(e); process.exit(1); });
