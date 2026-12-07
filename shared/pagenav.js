'use strict';
// Previous / Next buttons at the top and bottom of place pages (story order, as the Routes list) and Pokémon pages
// (Pokédex order), so you can step through them without going back to the menu. Shows the neighbour's name.
// Pure navigation: no saved state. Loaded after app.js; draws itself through AFTER_RENDER.
function pageNeighbours(page, id) {
  if (page === 'loc') {
    const i = state.index.findIndex(l => l.id === id);
    if (i < 0) return null;
    const mk = l => l && { href: `#/loc/${l.id}`, name: state.locations[l.id]?.name || l.name || l.id };
    return { prev: mk(state.index[i - 1]), next: mk(state.index[i + 1]) };
  }
  if (page === 'mon') {
    const n = parseInt(id, 10);
    if (!(n >= 1 && n <= state.dex.length)) return null;
    const mk = k => k >= 1 && k <= state.dex.length ? { href: `#/mon/${k}`, name: `#${String(k).padStart(3, '0')} ${mon(k).name}` } : null;
    return { prev: mk(n - 1), next: mk(n + 1) };
  }
  return null;
}
function pageNavHtml(page, id, pos) {
  const nb = pageNeighbours(page, id);
  if (!nb || (!nb.prev && !nb.next)) return '';
  const btn = (x, dir) => x ? `<a class="btn pagenav-${dir}" data-pagenav href="${x.href}"><small>${dir === 'prev' ? '‹ Previous' : 'Next ›'}</small><span>${esc(x.name)}</span></a>` : `<span class="pagenav-${dir} pagenav-none"></span>`;
  return `<nav class="pagenav" data-pos="${pos}" aria-label="Previous and next page">${btn(nb.prev, 'prev')}${btn(nb.next, 'next')}</nav>`;
}
AFTER_RENDER.push((page, id) => {
  const nav = pageNavHtml(page, id, 'top');
  if (!nav || typeof view.innerHTML !== 'string' || view.innerHTML.includes('class="pagenav"')) return;
  view.innerHTML = nav + view.innerHTML + pageNavHtml(page, id, 'bottom');
});
// stepping to a neighbour replaces the history entry, so Back still returns to where you came from, not through every page you flipped past
view.addEventListener('click', e => {
  const a = e.target.closest?.('[data-pagenav]');
  if (!a) return;
  e.preventDefault();
  location.replace(a.getAttribute('href'));
});
