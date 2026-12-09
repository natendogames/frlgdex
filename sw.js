// Offline support: precache the app shell and every data file on install, then serve
// network-first (always asking the server, so a new version shows right away) with the cache as fallback. Bump CACHE when shipping new files or data. The Emerald app shares this
// origin (natendogames.github.io), so only this app's own old caches are deleted.
const CACHE = 'frlg-dex-v65'
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'game-config.js', 'features.js', 'shared/tools.js', 'trackers.js', 'shared/modes.js', 'shared/saveimport.js', 'shared/map.js', 'shared/catchplan.js', 'shared/highvalue.js', 'shared/autoteam.js', 'shared/grind.js', 'shared/itemmap.js', 'shared/progress.js', 'shared/upnext.js', 'shared/goals.js', 'shared/worldmap.js', 'shared/builds.js', 'shared/pagenav.js', 'manifest.webmanifest', 'icons/icon.svg',
  'data/locations.json', 'data/pokedex.json', 'data/trainers.json', 'data/types.json', 'data/walkthrough.json', 'data/moves.json',
  'data/team-plan.json', 'data/tms.json', 'data/extras.json', 'data/save-map.json', 'data/region-map.json', 'data/worldmap.json', 'data/items.json', 'data/builds.json'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(SHELL);
    const idx = await (await c.match('data/locations.json')).json();
    await c.addAll(idx.locations.map(l => 'data/' + l.file));
  }));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('frlg-dex-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
