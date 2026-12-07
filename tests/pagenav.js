'use strict';
// Previous/Next buttons: every place page links to its neighbours in Routes-list order, every Pokémon page to its dex neighbours,
// the first/last page has only one button, and the links chain end to end. Run: node tests/pagenav.js
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [], fail = m => fails.push(m);
(async () => {
  const app = await loadApp(FILES), g = app.get, { state } = app;
  const nb = g('pageNeighbours'), html = g('pageNavHtml');
  const ids = state.index.map(l => l.id);
  ids.forEach((id, i) => {
    const r = nb('loc', id);
    if (!r) return fail(`loc ${id}: no neighbours`);
    if ((r.prev?.href || null) !== (i ? `#/loc/${ids[i - 1]}` : null)) fail(`loc ${id}: wrong previous`);
    if ((r.next?.href || null) !== (i < ids.length - 1 ? `#/loc/${ids[i + 1]}` : null)) fail(`loc ${id}: wrong next`);
    const h = html('loc', id, 'top');
    if ((h.match(/data-pagenav/g) || []).length !== (i && i < ids.length - 1 ? 2 : 1)) fail(`loc ${id}: wrong button count`);
  });
  for (let n = 1; n <= state.dex.length; n++) {
    const r = nb('mon', String(n));
    if ((r.prev ? r.prev.href : null) !== (n > 1 ? `#/mon/${n - 1}` : null) || (r.next ? r.next.href : null) !== (n < state.dex.length ? `#/mon/${n + 1}` : null)) fail(`mon ${n}: wrong neighbours`);
  }
  if (nb('loc', 'nowhere') || nb('mon', '0') || nb('dex')) fail('unknown pages must have no nav');
  // drawn on both ends of a rendered place page, once
  app.ctx.location.hash = `#/loc/${ids[1]}`; app.route();
  const v = app.view.innerHTML;
  if ((v.match(/class="pagenav"/g) || []).length !== 2) fail('place page should have a nav at top and bottom');
  if (!v.startsWith('<nav class="pagenav"')) fail('nav not at the top');
  app.route();
  if ((app.view.innerHTML.match(/class="pagenav"/g) || []).length !== 2) fail('re-render duplicated the nav');
  console.log(`${ids.length} places and ${state.dex.length} Pokémon checked`);
  if (fails.length) { console.error(fails.slice(0, 30).join('\n')); process.exit(1); }
  console.log('page nav OK');
})();
