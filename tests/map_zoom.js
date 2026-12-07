'use strict';
// Map zoom and full screen (itemmap.js): every drawn map has the zoom and full screen buttons, zoom stays between "whole map in view"
// and 6x, and the map box doesn't trap page scrolling (overscroll-behavior: contain on a map stops a swipe on it from scrolling the page).
// Run: node tests/map_zoom.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
(async () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (/overscroll-behavior\s*:\s*contain/.test(body) && /\.spotwrap\b/.test(sel) && !/\.full\b/.test(sel)) fail(`styles.css: "${sel.trim()}" traps page scrolling on a map`);
  const app = await loadApp(FILES), { state } = app, g = app.get;
  app.ctx.window.innerHeight = 800;
  const renderSpot = g('renderSpot'), zoomTo = g('spotZoomTo'), fitZoom = g('spotFitZoom'), tools = g('spotTools');
  let maps = 0;
  for (const l of state.index) {
    const f = path.join(__dirname, '..', 'data', 'itemmaps', l.id + '.json');
    if (!fs.existsSync(f)) continue;
    app.ctx.location.hash = `#/spot/${l.id}/all`;
    await renderSpot(l.id, 'all');
    const page = app.view.innerHTML || '';
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    const n = (re) => (page.match(re) || []).length;
    for (const m of d.maps) maps++;
    if (n(/data-mapfull/g) !== d.maps.length) fail(`${l.id}: ${n(/data-mapfull/g)} full screen buttons for ${d.maps.length} maps`);
    for (const k of ['in', 'out', 'fit']) if (n(new RegExp(`data-mapzoom="${k}"`, 'g')) !== d.maps.length) fail(`${l.id}: missing zoom ${k} button on some map`);
    if (n(/data-minw=/g) !== d.maps.length) fail(`${l.id}: a map has no data-minw`);
  }
  // zoom limits, with a stand-in map box
  const mk = (cw, minW, vw, vh) => {
    const svg = { viewBox: { baseVal: { width: vw, height: vh } }, dataset: { minw: String(minW) }, style: {}, get clientWidth() { return Math.max(cw, minW * (w._z || 1), cw * (w._z || 1)); }, get clientHeight() { return this.clientWidth * vh / vw; } };
    const w = { clientWidth: cw, clientHeight: 600, scrollLeft: 0, scrollTop: 0, _z: 1, dataset: {}, classList: { toggle() {}, contains: () => false }, closest: () => null, querySelector: () => svg };
    return w;
  };
  for (const [cw, minW, vw, vh] of [[360, 280, 320, 640], [360, 1200, 960, 320], [360, 360, 640, 640]]) {
    const w = mk(cw, minW, vw, vh), fit = Math.min(1, fitZoom(w));
    zoomTo(w, 100); if (Math.abs(w._z - 6) > 1e-9) fail(`zoom in stops at ${w._z}, not 6x`);
    zoomTo(w, 0.0001); if (w._z < fit - 1e-9 || w._z > 1) fail(`zoom out went to ${w._z}, fit is ${fit}`);
    if (fit <= 0 || fit > 1) fail(`fit zoom ${fit} out of range`);
  }
  // every map opens at Fit, including one reached through an exit; only a redraw of a map you already zoomed keeps its zoom
  const iz = g('spotInitialZoom');
  if (iz(false, 0.4) !== 0.4 || iz(false, 3) !== 1 || iz(false, NaN) !== 1 || iz(false, 0) !== 1) fail('a new map must start at Fit (never more than 1)');
  if (iz(true, 0.4) !== null) fail('a redraw keeps the zoom you had');
  const src = fs.readFileSync(path.join(__dirname, '..', 'shared', 'itemmap.js'), 'utf8');
  if (!/spotInitialZoom\(had\[i\], spotFitZoom\(w\)\)/.test(src) || !/spotFullSet\(spotFull, true\);\s*\/\/[^\n]*\n[^\n]*\n\s*wraps\.forEach/.test(src)) fail('renderSpot must apply Fit to every map without a saved view, after full screen is set');
  if (/spotView\[[^\]]*\]\s*=/.test(src.replace(/spotView\[spotViewKey\(w\)\]/g, ''))) fail('zoom must be saved per page and map, not shared');
  console.log(`${maps} maps checked`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('every map has zoom and full screen; zoom is clamped; page scroll is not trapped');
})();
