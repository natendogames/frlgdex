'use strict';
// World map: every outdoor map joined into one drawing of the whole region (data/worldmap.json, built from the game's
// map connections by scripts/worldmap.py), shaded by how much of each place you've done. Drag to move, pinch, scroll
// or use the buttons to zoom, tap a place to open its page or its drawn map. Caves and places you reach through a door
// (or by diving, like Sootopolis) are pins.
// Same file in all three apps.

const WORLD_PX = 4;  // pixels per tile in the drawn base image
// how far through a place is: 'later' (not reached in the story yet), 'none', 'some' or 'done', and the fraction done
function worldShade(lid) {
  const loc = state.locations[lid];
  if (!loc) return { kind: 'none', d: 0, t: 0, f: 0 };
  const { done: d, total: t } = locStats(loc), f = t ? d / t : 1;
  const later = typeof currentStage === 'function' && stageOf(lid) > currentStage() && !(typeof storyDone === 'function' && storyDone(lid));
  return { kind: t && d === t ? 'done' : d ? 'some' : later ? 'later' : 'none', d, t, f };
}
// the place's name drawn on the map: towns always, routes when zoomed in
const worldIsTown = lid => /-(city|town)$/.test(lid) || ['ever-grande-city', 'battle-frontier', 'pallet-town', 'indigo-plateau'].includes(lid) || /^(one|two|three|four|five|six|seven)-island$/.test(lid);
// the box a map's own tiles fill: all of it, or one area of a split route (the rest of its box is blank)
const worldBox = m => m.own ? { x: m.x + m.own[0], y: m.y + m.own[1], w: m.own[2] - m.own[0], h: m.own[3] - m.own[1] } : m;
function worldPlaces(reg) {
  // each place on the map: its maps' box and middle, for labels and the progress tint
  if (reg._places) return reg._places;
  const by = {};
  for (const m of reg.maps) {
    const p = (by[m.loc] ||= { loc: m.loc, maps: [], area: 0, cx: 0, cy: 0 });
    const b = worldBox(m);
    p.maps.push(m); const a = b.w * b.h;
    p.cx = (p.cx * p.area + (b.x + b.w / 2) * a) / (p.area + a); p.cy = (p.cy * p.area + (b.y + b.h / 2) * a) / (p.area + a); p.area += a;
  }
  return (reg._places = Object.values(by));
}
// what's under a tile of the map: a pin (within r tiles) first, then the map there
function worldHit(reg, x, y, r = 3) {
  let best = null, bd = r * r + 1e-9;
  for (const p of reg.pins || []) { const d = (p.x + .5 - x) ** 2 + (p.y + .5 - y) ** 2; if (d <= bd) { bd = d; best = p; } }
  if (best) return { loc: best.loc, pin: best };
  const at = m => x >= m.x && y >= m.y && x < m.x + m.w && y < m.y + m.h;
  const m = reg.maps.find(m => at(m) && m.tiles[Math.floor(y - m.y) * m.w + Math.floor(x - m.x)] !== ' ') || reg.maps.find(at);  // (areas of a split route share a box: the one with a tile there)
  return m ? { loc: m.loc, map: m.open } : null;
}
// the card under the map for the place you tapped
function worldPanel(hit) {
  const loc = state.locations[hit.loc];
  if (!loc) return '';
  const s = worldShade(hit.loc);
  const spot = hit.map ? spotHref(hit.loc, 'map:' + hit.map) : loc.mapCount ? spotHref(hit.loc, 'all') : '';
  const pinNote = hit.pin ? `<div class="meta">${hit.pin.by === 'door' ? 'Enter by the door at the pin' : 'Not joined to the outdoor maps: the pin shows where it is on the town map'}</div>` : '';
  return `<div class="card worldsel"><div class="name"><b>${esc(loc.name)}</b> <span class="meta">${s.d}/${s.t} done${s.kind === 'later' ? ' · later in the story' : ''}</span></div>${bar(s.d, s.t)}${pinNote}
    <div class="chips" style="margin-top:8px"><a class="btn" href="#/loc/${hit.loc}">Open page</a>${spot ? `<a class="btn" href="${spot}">Show on map</a>` : ''}</div></div>`;
}
const WORLD_COL = { '#': 'wall', '.': 'floor', g: 'grass', w: 'water', f: 'water', s: 'sand', i: 'ice', l: 'ledge' };
function worldBase(reg) {
  // the region drawn once, WORLD_PX pixels a tile, in our own tile style (the same colours as the place maps)
  const css = getComputedStyle(document.documentElement), c = n => css.getPropertyValue('--map-' + n).trim() || '#888';
  const key = document.documentElement.dataset.theme + matchMedia('(prefers-color-scheme: dark)').matches;
  if (reg._base && reg._baseKey === key) return reg._base;
  const P = WORLD_PX, cv = document.createElement('canvas');
  cv.width = reg.w * P; cv.height = reg.h * P;
  const g = cv.getContext('2d'), col = {}, ink = { grass: c('grass-ink'), water: c('water-ink'), wall: c('wall-ink'), sand: c('sand-ink') };
  for (const k of new Set(Object.values(WORLD_COL))) col[k] = c(k);
  for (const m of reg.maps) {
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (m.tiles[y * m.w + x] === ' ') continue;
      const t = WORLD_COL[m.tiles[y * m.w + x]] || 'floor', X = (m.x + x) * P, Y = (m.y + y) * P;
      g.fillStyle = col[t]; g.fillRect(X, Y, P, P);
      if (ink[t] && (x + y) % 2 === 0) { g.fillStyle = ink[t]; t === 'water' ? g.fillRect(X, Y + 1, P / 2, 1) : g.fillRect(X + 1, Y + 1, 1, t === 'grass' ? 2 : 1); }
    }
  }
  reg._base = cv; reg._baseKey = key;
  return cv;
}
function renderWorld(arg) {
  setHeader('World map', true, 'routes');
  if (!state.worldMap) {
    view.innerHTML = '<div class="card">Loading the map…</div>';
    getJSON('data/worldmap.json').then(d => { state.worldMap = d; if (location.hash.startsWith('#/world')) renderWorld(arg); })
      .catch(err => { view.innerHTML = `<div class="card">Could not load the map: ${esc(err.message)}</div>`; });
    return;
  }
  const regs = state.worldMap.regions, reg = regs.find(r => r.name === arg) || regs[0];
  const sel = state.worldSel && state.worldSel.region === reg.name ? state.worldSel : null;
  view.innerHTML = `${regs.length > 1 ? `<div class="chips" style="margin-bottom:10px">${regs.map(r => `<a class="chip ${r === reg ? 'on' : ''}" href="#/world/${encodeURIComponent(r.name)}">${esc(r.name)}</a>`).join('')}</div>` : ''}
    <div class="card worldcard"><div class="worldwrap"><canvas class="worldmap" role="img" aria-label="${esc(reg.name)} world map, ${reg.maps.length} outdoor maps"></canvas>
      <div class="worldzoom"><button class="btn" data-wz="in" aria-label="Zoom in">+</button><button class="btn" data-wz="out" aria-label="Zoom out">−</button></div></div>
    <div class="chips worldbtns"><button class="btn" data-wz="here">Where I am</button><button class="btn" data-wz="fit">Whole map</button></div>
    <div class="worldkey"><span><i style="background:var(--done)"></i>All done</span><span><i style="background:color-mix(in srgb, var(--done) 45%, transparent)"></i>Started</span><span><i style="background:var(--map-floor)"></i>Not started</span><span><i style="background:#777"></i>Later in the story</span><span><i class="pin"></i>Cave or building</span></div>
    <p class="note">Drag to move, pinch or scroll to zoom, tap a place to open it. Outlined: where you are.</p></div>
    <div id="worldSel">${sel ? worldPanel(sel) : ''}</div>
    <ul class="sr-only">${worldPlaces(reg).map(p => `<li><a href="#/loc/${p.loc}">${esc(state.locations[p.loc]?.name || p.loc)}</a></li>`).join('')}</ul>`;
  const cv = view.querySelector?.('canvas.worldmap');
  if (!cv || !cv.getContext) return;  // (no canvas: tests)
  worldDraw(cv, reg);
}
function worldDraw(cv, reg) {
  const wrap = cv.parentElement, dpr = window.devicePixelRatio || 1, P = WORLD_PX;
  const here = state.index[currentStage()].id;
  const vs = (state.worldView ||= {});
  let v = vs[reg.name];
  const size = () => { const W = wrap.clientWidth, H = Math.round(Math.min(window.innerHeight * .68, Math.max(240, W * reg.h / reg.w + 60))); cv.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; return [W, H]; };
  let [W, H] = size();
  const fitS = () => Math.min(W / reg.w, H / reg.h);
  const fit = () => { const s = fitS(); return { s, ox: (W - reg.w * s) / 2, oy: (H - reg.h * s) / 2 }; };
  const clamp = () => {
    v.s = Math.min(Math.max(v.s, fitS() * .9), 24);
    const mw = reg.w * v.s, mh = reg.h * v.s;
    v.ox = mw < W ? (W - mw) / 2 : Math.min(W * .25, Math.max(W * .75 - mw, v.ox));
    v.oy = mh < H ? (H - mh) / 2 : Math.min(H * .25, Math.max(H * .75 - mh, v.oy));
  };
  const centerOn = (lid, s) => {
    const p = worldPlaces(reg).find(p => p.loc === lid) || (reg.pins || []).find(p => p.loc === lid);
    if (!p) return false;
    v.s = s; v.ox = W / 2 - (p.cx ?? p.x) * s; v.oy = H / 2 - (p.cy ?? p.y) * s; clamp(); return true;
  };
  if (!v) { v = vs[reg.name] = fit(); if (!centerOn(here, Math.max(fitS() * 2.5, 2))) v = vs[reg.name] = fit(); }
  clamp();
  const base = worldBase(reg), g = cv.getContext('2d');
  const tint = { done: 'rgba(46,139,87,.55)', some: 'rgba(46,139,87,.25)', later: 'rgba(120,120,130,.38)' };
  const draw = () => {
    const css = getComputedStyle(document.documentElement), txt = css.getPropertyValue('--text').trim() || '#000', bg = css.getPropertyValue('--card').trim() || '#fff';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = css.getPropertyValue('--bg').trim() || '#eee'; g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = v.s < P;
    g.drawImage(base, v.ox, v.oy, reg.w * v.s, reg.h * v.s);
    const X = x => v.ox + x * v.s, Y = y => v.oy + y * v.s;
    const places = worldPlaces(reg);
    for (const p of places) {
      const sh = worldShade(p.loc);
      for (const m0 of p.maps) {
        const m = worldBox(m0);
        if (tint[sh.kind]) { g.fillStyle = tint[sh.kind]; g.fillRect(X(m.x), Y(m.y), m.w * v.s, m.h * v.s); }
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.strokeRect(X(m.x) + .5, Y(m.y) + .5, m.w * v.s - 1, m.h * v.s - 1);
      }
    }
    // where you are, and the place you tapped
    for (const [lid, color, lw] of [[here, txt, 3], [sel()?.loc, '#e0218a', 3]]) {
      const p = lid && places.find(p => p.loc === lid);
      if (p) { g.strokeStyle = color; g.lineWidth = lw; for (const m0 of p.maps) { const m = worldBox(m0); g.strokeRect(X(m.x), Y(m.y), m.w * v.s, m.h * v.s); } }
    }
    // pins: caves and places through a door
    const r = Math.max(4, Math.min(9, v.s * 1.6));
    for (const p of reg.pins || []) {
      const sh = worldShade(p.loc), cx = X(p.x + .5), cy = Y(p.y + .5);
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = sh.kind === 'done' ? '#2e8b57' : sh.kind === 'later' ? '#8a8a94' : '#5a3fa0'; g.fill();
      g.lineWidth = p.loc === sel()?.loc ? 3 : 1.5; g.strokeStyle = p.loc === sel()?.loc ? '#e0218a' : p.loc === here ? txt : '#fff'; g.stroke();
    }
    // names: towns always, routes and pins once zoomed in enough to read them
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    // (a name that would overlap one already drawn is left out: zoom in to see it)
    const boxes = [];
    const label = (t, x, y, big) => {
      g.font = `${big ? 600 : 500} ${big ? 13 : 11}px system-ui, sans-serif`;
      const w = g.measureText(t).width + 6, h = big ? 17 : 15, b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (b[2] < 0 || b[0] > W || b[3] < 0 || b[1] > H || boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return;
      boxes.push(b); g.lineWidth = 3; g.strokeStyle = bg; g.strokeText(t, x, y); g.fillStyle = txt; g.fillText(t, x, y);
    };
    const named = places.filter(p => worldIsTown(p.loc)).concat(v.s >= 1.6 ? places.filter(p => !worldIsTown(p.loc)) : []);
    for (const p of named) label(state.locations[p.loc]?.name || p.loc, X(p.cx), Y(p.cy), worldIsTown(p.loc));
    if (v.s >= 3) for (const p of reg.pins || []) label(state.locations[p.loc]?.name || p.loc, X(p.x + .5), Y(p.y + .5) - r - 8, false);
  };
  const sel = () => state.worldSel && state.worldSel.region === reg.name ? state.worldSel : null;
  draw();
  // Drag, pinch, wheel and tap. A mouse drags with the pointer; on a touch screen one finger scrolls the page unless the
  // map is zoomed in (then it moves the map), and two fingers pinch and move the map, so the page can always be scrolled.
  const at = (e, t = e) => { const b = cv.getBoundingClientRect(); return [t.clientX - b.left, t.clientY - b.top]; };
  const zoomAt = (k, sx, sy) => { const s0 = v.s; v.s *= k; clamp(); const k2 = v.s / s0; v.ox = sx - (sx - v.ox) * k2; v.oy = sy - (sy - v.oy) * k2; clamp(); draw(); };
  const tapAt = (x, y) => {
    const hit = worldHit(reg, (x - v.ox) / v.s, (y - v.oy) / v.s, Math.max(1.5, 12 / v.s));
    state.worldSel = hit ? { region: reg.name, ...hit } : null;
    document.getElementById('worldSel').innerHTML = hit ? worldPanel(hit) : '';
    draw();
  };
  let drag = null;
  cv.onpointerdown = e => { if (e.pointerType === 'touch') return; cv.setPointerCapture?.(e.pointerId); drag = { x: e.clientX, y: e.clientY, moved: 0 }; };
  cv.onpointermove = e => {
    if (!drag || e.pointerType === 'touch') return;
    drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);
    v.ox += e.clientX - drag.x; v.oy += e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; clamp(); draw();
  };
  cv.onpointerup = e => { if (!drag || e.pointerType === 'touch') return; const d = drag; drag = null; if (d.moved <= 8) tapAt(...at(e)); };
  cv.onpointercancel = () => { drag = null; };
  let tc = null;  // touch: {n fingers, last positions, moved, started}
  const mid = ts => [(ts[0].clientX + ts[ts.length - 1].clientX) / 2, (ts[0].clientY + ts[ts.length - 1].clientY) / 2];
  const dist = ts => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
  cv.ontouchstart = e => { tc = { m: mid(e.touches), d: e.touches.length > 1 ? dist(e.touches) : 0, moved: 0, n: e.touches.length, t: Date.now() }; };
  cv.addEventListener('touchmove', e => {
    if (!tc) return;
    const m = mid(e.touches), zoomed = v.s > fitS() * 1.05;
    if (e.touches.length > 1 || zoomed) {
      e.preventDefault();
      if (e.touches.length > 1 && tc.d) { const d = dist(e.touches), b = cv.getBoundingClientRect(); zoomAt(d / tc.d, m[0] - b.left, m[1] - b.top); tc.d = d; }
      v.ox += m[0] - tc.m[0]; v.oy += m[1] - tc.m[1]; clamp(); draw();
    }
    tc.moved += Math.abs(m[0] - tc.m[0]) + Math.abs(m[1] - tc.m[1]); tc.m = m; if (e.touches.length > 1) tc.n = 2;
  }, { passive: false });
  cv.ontouchend = e => {
    if (!tc) return;
    const t = tc; if (!e.touches.length) tc = null; else { tc.m = mid(e.touches); tc.d = e.touches.length > 1 ? dist(e.touches) : 0; }
    if (!e.touches.length && t.n === 1 && t.moved <= 8 && Date.now() - t.t < 600) { e.preventDefault(); tapAt(...at(e, e.changedTouches[0])); }
  };
  cv.ontouchcancel = () => { tc = null; };
  cv.onwheel = e => { e.preventDefault(); const [x, y] = at(e); zoomAt(Math.exp(-e.deltaY * .0015), x, y); };
  view.querySelectorAll('[data-wz]').forEach(b => b.onclick = () => {
    const k = b.dataset.wz;
    if (k === 'in' || k === 'out') zoomAt(k === 'in' ? 1.6 : 1 / 1.6, W / 2, H / 2);
    else { if (k === 'fit' || !centerOn(here, Math.max(v.s, fitS() * 2.5, 2))) Object.assign(v, fit()); draw(); }
  });
  // one resize listener for the page, replaced on each draw (not piled up across renders)
  if (state.worldResize) window.removeEventListener('resize', state.worldResize);
  state.worldResize = () => { if (cv.isConnected) { [W, H] = size(); clamp(); draw(); } };
  window.addEventListener('resize', state.worldResize);
}
Object.assign(PAGES, { world: renderWorld });
TOOLS.push({ id: '#/world', title: 'World map', desc: 'Every route and town joined into one zoomable map, shaded by how much of each place you have done' });
