'use strict';
// Tap a trainer on a "Show on map" map and their full card (team, levels, moves, battle picks, defeated box) opens over
// the map: the same card as on the place page. Checks every trainer placed on a map, in every place.
// Run: node tests/map_trainer_cards.js
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, g = app.get, tk = g('trainerKey'), renderSpot = g('renderSpot'), sheetHtml = g('spotSheetHtml');
  const s = app.cur();
  // the tap handler on the map page (itemmap.js adds the last click handler, so it is the one the test DOM kept)
  const click = app.view._l.click;
  let n = 0;
  for (const l of state.index) {
    const loc = state.locations[l.id], placed = (loc.trainers || []).filter(t => t.map);
    if (!placed.length) continue;
    app.ctx.location.hash = `#/spot/${l.id}/all`;
    await renderSpot(l.id, 'all');
    const page = app.view.innerHTML || '';
    for (const t of placed) {
      n++;
      const id = 'trainer:' + t.id, href = `#/spot/${l.id}/${encodeURIComponent(id)}`, key = tk(l.id, t);
      // the figure and its letter on the map both open the card
      if ((page.match(new RegExp(`<a href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" data-sheet="${esc(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">`, 'g')) || []).length < 2) fail(`${l.id}: ${t.name}'s marker on the map doesn't open the card`);
      for (const beaten of [false, true]) {
        if (beaten) s.checks[key] = true; else delete s.checks[key];
        const h = sheetHtml(l.id, id);
        if (!h) { fail(`${l.id}: no card for ${t.name}`); continue; }
        if (!h.includes(`class="tcheck" data-key="${esc(key)}"`)) fail(`${l.id}: ${t.name}'s card has no defeated box`);
        if (beaten && !/class="tcheck"[^>]*checked/.test(h)) fail(`${l.id}: beaten ${t.name} isn't ticked on the card`);
        if (!/<details class="card trainer[^>]*\sopen>/.test(h)) fail(`${l.id}: ${t.name}'s card opens folded${beaten ? ' once beaten' : ''}`);
        if (h.includes('Show on map')) fail(`${l.id}: ${t.name}'s card over the map links to the map again`);
        if (!h.includes('data-sheetclose')) fail(`${l.id}: ${t.name}'s card has no Close button`);
        for (const p of t.party || []) if (!h.includes(esc(app.mon(p.species ?? p.dex ?? p.name)?.name || p.name || ''))) { fail(`${l.id}: ${t.name}'s card is missing ${p.species ?? p.name}`); break; }
      }
      delete s.checks[key];
      // tapping the marker (or the trainer's row in the key under the map: same address) opens it in place
      for (const where of ['marker', 'key']) {
        let stopped = false;
        const a = where === 'marker' ? { getAttribute: () => href, dataset: { sheet: id } } : { getAttribute: () => href, dataset: {} };
        click({ target: { closest: sel => sel === '[data-sheet], a[href]' ? a : null }, preventDefault() { stopped = true; } });
        const open = g('spotSheet');
        if (!stopped || !open || open.id !== id || open.loc !== l.id) fail(`${l.id}: tapping ${t.name}'s ${where} doesn't open the card`);
        g('spotSheetClose')(true);
      }
    }
  }
  // the card follows your team: with a team set, it shows battle picks for it
  { const l = state.index.find(x => (state.locations[x.id].trainers || []).some(t => t.map && t.party)), t = state.locations[l.id].trainers.find(t => t.map && t.party);
    const was = s.team; s.team = [t.party[0].dex];  // any team will do: picks show for it
    const onPage = (() => { app.ctx.location.hash = `#/loc/${l.id}`; app.route(); return app.view.innerHTML || ''; })();
    const h = sheetHtml(l.id, 'trainer:' + t.id), body = x => x.replace(/<details[^>]*>/, '').replace(/<a class="tag catchlink spotlink"[^>]*>Show on map<\/a>/, '').replace(/id="cb\d+"|for="cb\d+"/g, '');
    const card = (onPage.match(new RegExp(`<details class="card trainer[^>]*><summary><input[^>]*data-key="${esc(tk(l.id, t)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^]*?</details>`)) || [''])[0];
    if (!card || !h.includes(body(card).slice(0, 2000))) fail(`${l.id}: ${t.name}'s card over the map differs from the one on the page`);
    s.team = was; }
  console.log(`${n} trainers on maps checked`);
  if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
  console.log('every trainer on a map opens their full card');
})();
