'use strict';
// "Show on map": a drawing of the map an item or trainer is on, with a marker on its exact tile. The maps are drawn at build time
// from the game's tile data (scripts/mapdraw.py writes data/itemmaps/<place>.json), not from its artwork. Shared by
// the FireRed/LeafGreen, Emerald and Seaglass apps. Page: #/spot/<place id>/<item id | trainer:<id> | gift:<id> | all>.
const SPOT_FILL = { '#': 'url(#sp-wall)', g: 'url(#sp-grass)', w: 'url(#sp-water)', f: 'url(#sp-fall)', s: 'url(#sp-sand)', i: 'var(--map-ice)', l: 'var(--map-ledge)', '»': 'var(--map-ledge)', '«': 'var(--map-ledge)', '⌃': 'var(--map-ledge)',
  t: 'var(--map-thin)', x: 'var(--map-cracked-ice)', k: 'url(#sp-crack)', o: 'var(--map-hole)', S: 'var(--map-stop)', '→': 'var(--map-spin)', '←': 'var(--map-spin)', '↑': 'var(--map-spin)', '↓': 'var(--map-spin)' };
// our own simple tile drawings: grass tufts, water ripples, sand specks, a rough wall
const SPOT_DEFS = `<defs>
  <pattern id="sp-grass" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-grass)"/><path d="M1.5 6.5l1-3 1 3M4.5 7.5l1-3 1 3" fill="none" stroke="var(--map-grass-ink)" stroke-width=".9"/></pattern>
  <pattern id="sp-water" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-water)"/><path d="M0 3q2-1.5 4 0t4 0M0 7q2-1.5 4 0t4 0" fill="none" stroke="var(--map-water-ink)" stroke-width=".7"/></pattern>
  <pattern id="sp-fall" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-water)"/><path d="M2 0v8M6 0v8" stroke="var(--map-water-ink)" stroke-width="1"/></pattern>
  <pattern id="sp-sand" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-sand)"/><circle cx="2" cy="2" r=".6" fill="var(--map-sand-ink)"/><circle cx="6" cy="5" r=".6" fill="var(--map-sand-ink)"/></pattern>
  <pattern id="sp-wild1" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.1" fill="var(--map-wild)" opacity=".75"/></pattern>
  <pattern id="sp-wild2" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.1" fill="var(--map-wild-water)" opacity=".8"/></pattern>
  <pattern id="sp-crack" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-crack)"/><path d="M1 1l3 3-1 3M7 0L5 4l2 4M4 4l-3 2" fill="none" stroke="var(--map-crack-ink)" stroke-width=".7"/></pattern>
  <pattern id="sp-wall" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-wall)"/><path d="M0 8L8 0" stroke="var(--map-wall-ink)" stroke-width=".6"/></pattern>
  <pattern id="sp-later" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--map-later-tint)"/><path d="M0 0v6" stroke="var(--map-later)" stroke-width="1.6"/></pattern>
  <marker id="sp-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="var(--map-route)"/></marker>
</defs>`;
// Map options (saved with your progress and synced): "First visit only" hides the parts you can't reach yet and what's in them;
// "Route line" draws the way through. Areas you can't reach yet are hatched and labelled with what they need.
const spotOpt = (k, dflt) => pref('spot-' + k, dflt);
const spotOpts = () => ({ first: spotOpt('first', false), route: spotOpt('route', true) });
function spotOptsHtml(o) {
  const box = (k, on, label, hint) => `<label class="spotopt"><input type="checkbox" data-spotopt="${k}"${on ? ' checked' : ''}> <b>${label}</b> <span class="note">${hint}</span></label>`;
  return `<div class="card spotopts">${box('first', o.first, 'First visit only', 'hide the hatched areas you can only reach later, and what\'s in them')}${box('route', o.route, 'Route line', 'the way through, with a branch off to each thing')}</div>`;
}
// the parts of a map you can't reach on a first visit: hatched, with a label saying what they need (or fogged over
// with First visit only on)
const SPOT_ZC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
// a hatched area opens once your game progress meets what it needs (Surf, a badge, a story point...)
const spotZoneOpen = n => !!n && typeof needMet === 'function' && needMet(n[1]);
function spotZones(m, first) {
  const z = m.zones;
  if (!z) return { under: '', over: '' };
  const T = 8;
  let under = '', over = '';
  for (let y = 0; y < m.h; y++) {
    let x = 0;
    while (x < m.w) {
      const c = z.t[y * m.w + x];
      let e = x + 1;
      while (e < m.w && z.t[y * m.w + e] === c) e++;
      if (c !== '.' && !spotZoneOpen(z.n[SPOT_ZC.indexOf(c)])) {
        const n = z.n[SPOT_ZC.indexOf(c)];
        under += `<rect class="spotzone" x="${x * T}" y="${y * T}" width="${(e - x) * T}" height="${T}" fill="${first ? 'var(--map-fog)' : 'url(#sp-later)'}"><title>Come back later: ${esc(n ? n[1] : '')}</title></rect>`;
      }
      x = e;
    }
  }
  if (!first) for (const [x, y, i] of z.l) {
    if (spotZoneOpen(z.n[i])) continue;
    const n = z.n[i], text = n[0], wd = 8 + text.length * 4.3, W = m.w * T, H = m.h * T;
    const cx = Math.min(Math.max(x * T + 4, wd / 2 + 1), W - wd / 2 - 1), cy = Math.min(Math.max(y * T + 4, 6), H - 6);
    over += `<g class="spotzonelbl"><title>Come back later: ${esc(n[1])}</title><rect x="${cx - wd / 2}" y="${cy - 5}" width="${wd}" height="10" rx="5" fill="var(--map-badge)" stroke="var(--map-later)" stroke-width="1" stroke-dasharray="2 1.5"/><text x="${cx}" y="${cy + 2.6}" text-anchor="middle" font-size="7" font-weight="700" fill="var(--map-later)">${esc(text)}</text></g>`;
  }
  return { under, over };
}
// the way through on a first visit: a dotted line from the way in to the way on, and a thinner one off to each thing
function spotRoute(m) {
  const T = 8, pts = p => p.map(([x, y]) => `${x * T + 4},${y * T + 4}`).join(' ');
  const W = m.w * T, H = m.h * T, taken = (m.exits || []).map(e => spotExitBox(e, W, H)).concat(['items', 'trainers', 'gifts'].flatMap(k => m[k] || []).map(t => ({ cx: t.x * T + 11, cy: t.y * T - 2, wd: 14, hh: 12 })));
  let r = '';
  for (const part of m.route || []) {
    for (const sp of part.spurs) r += `<polyline class="spotspur" points="${pts(sp)}" fill="none" stroke="var(--map-route)" stroke-width="1.4" stroke-dasharray="1.5 2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`;
    const [x0, y0] = part.main[0];
    if (part.main.length > 1) r += `<polyline class="spotroute" points="${pts(part.main)}" fill="none" stroke="var(--map-route)" stroke-width="2.4" stroke-dasharray="2.5 3" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#sp-arrow)"/>`;
    r += `<circle class="spotstart" cx="${x0 * T + 4}" cy="${y0 * T + 4}" r="3" fill="var(--map-route)"><title>${part.from ? 'Start here when you come in from ' + esc(part.from) : 'Start here on your first visit'}</title></circle>`;
    if (part.from) {  // a later trip: a badge saying where you come in from, kept clear of the exit labels and the other badges
      const text = `Start: from ${part.from}`.length > 30 ? `Start: from ${part.from}`.slice(0, 29) + '…' : `Start: from ${part.from}`, wd = 6 + text.length * 3.7, hh = 9;
      const sx = x0 * T + 4, sy = y0 * T + 4, hit = (a, b) => Math.abs(a.cx - b.cx) < (a.wd + b.wd) / 2 + 1 && Math.abs(a.cy - b.cy) < (a.hh + b.hh) / 2 + 1;
      const cand = [];  // spots around the start dot, nearest first, inside the map
      for (let dy = -48; dy <= 48; dy += 6) for (let dx = -64; dx <= 64; dx += 8) cand.push({ cx: sx + dx, cy: sy + dy, wd, hh, d: Math.hypot(dx * 0.6, dy) + (Math.abs(dy) < 8 && Math.abs(dx) < wd / 2 + 6 ? 40 : 0) });
      const inside = c => c.cx - wd / 2 >= 1 && c.cx + wd / 2 <= W - 1 && c.cy - hh / 2 >= 1 && c.cy + hh / 2 <= H - 1;
      const ok = cand.filter(inside).sort((a, b) => a.d - b.d);
      const box = ok.find(c => !taken.some(t => hit(c, t))) || ok.sort((a, b) => taken.filter(t => hit(a, t)).length - taken.filter(t => hit(b, t)).length || a.d - b.d)[0] || { cx: Math.min(Math.max(sx, wd / 2 + 1), W - wd / 2 - 1), cy: Math.min(Math.max(sy, hh / 2 + 1), H - hh / 2 - 1), wd, hh };
      taken.push(box);
      r += `<g class="spotfrom"><title>${esc(text)}</title><rect x="${box.cx - wd / 2}" y="${box.cy - hh / 2}" width="${wd}" height="${hh}" rx="4" fill="var(--map-badge)" stroke="var(--map-route)" stroke-width="1"/><text x="${box.cx}" y="${box.cy + 2.5}" text-anchor="middle" font-size="6.2" font-weight="700" fill="var(--map-route)">${esc(text)}</text></g>`;
    }
  }
  return r;
}
// what the hatched areas need, in full, under the map
function spotZoneList(m, first, routeOn) {
  const z = m.zones;
  const nr = m.noroute && routeOn ? `<p class="note spotnoroute"><b>No route line on this map.</b> Part of it is behind a puzzle (switches, gates or tides) that the walk can't solve, so the way to ${m.noroute.length} thing${m.noroute.length === 1 ? '' : 's'} here isn't drawn.</p>` : '';
  const shut = z && z.n.filter(n => !spotZoneOpen(n));
  if (!z || !shut.length) return nr;
  return nr + `<div class="spotzones"><b>${first ? 'Hidden for now' : 'Hatched: come back later'}</b>${shut.map(([a, b]) => `<div class="note"><span class="zonetag">${esc(a)}</span> ${esc(b)}</div>`).join('')}</div>`;
}
const SPOT_ZONE = { d: ['var(--map-dive)', 'Deep water: Dive here'], m: ['var(--map-mach)', 'Mach Bike slope'], r: ['var(--map-acro)', 'Acro Bike rail or bumpy slope'] };
const spotSpecialText = sp => `${sp.name}${sp.later ? ` (come back later: ${sp.need})` : sp.need ? ` (needs ${sp.need})` : ''} · ${sp.note}`;
const spotCache = {};
const spotData = id => spotCache[id] ||= getJSON(`data/itemmaps/${id}.json`).catch(e => { delete spotCache[id]; throw e; });
// the button on an item row or trainer card (a trainer's target is "trainer:<id>")
function spotLink(locId, it) {
  return it && it.map ? ` <a class="tag catchlink spotlink" href="#/spot/${locId}/${encodeURIComponent(it.id)}">Show on map</a>` : '';
}
const spotHref = (locId, id) => `#/spot/${locId}/${encodeURIComponent(id)}`;
// a plain person: head and shoulders
const spotPerson = (cx, cy, col, big) => { const k = big ? 1.5 : 1; return `<circle cx="${cx}" cy="${cy - 2.2 * k}" r="${1.8 * k}" fill="${col}"/><path d="M${cx - 3 * k} ${cy + 3.6 * k}q0-4.6 ${3 * k}-4.6t${3 * k} 4.6z" fill="${col}"/>`; };
// an item: a plain ball with a shine
const spotBall = (cx, cy, col) => `<circle cx="${cx}" cy="${cy}" r="3.2" fill="${col}" stroke="var(--map-ink)" stroke-width=".5"/><circle cx="${cx - 1}" cy="${cy - 1.1}" r=".9" fill="#fff" opacity=".85"/>`;
// labels: things to collect (items, and people who give you something) numbered 1, 2, 3 and trainers lettered A, B, C
// in the order you come across them on a first visit. The build works them out (lbl) and the place page lists things
// in the same order with the same labels; they stay put as you tick things off.
const spotLetter = i => (i >= 26 ? spotLetter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
function spotLabels(m) {
  // o: the order you reach them on your first visit, worked out at build time (scripts/mapdraw.py)
  const byPos = (a, b) => (a.o ?? 1e9) - (b.o ?? 1e9) || a.y - b.y || a.x - b.x;
  const items = [...m.items].sort(byPos).map((it, i) => ({ ...it, label: it.lbl || String(i + 1) }));
  const trainers = [...(m.trainers || [])].sort(byPos).map((t, i) => ({ ...t, label: t.lbl || spotLetter(i) }));
  const gifts = [...(m.gifts || [])].sort(byPos).map(g => ({ ...g, label: g.lbl || '' }));
  return { items, trainers, gifts };
}
const spotBadge = (x, y, W, text, col, later) => {
  const bx = Math.min(Math.max(x + 7, 6), W - 6), by = Math.max(y - 6, 6), wd = text.length > 1 ? 5 + text.length * 4.6 : 11.5;
  return `<rect x="${bx - wd / 2}" y="${by - 5.75}" width="${wd}" height="11.5" rx="5.75" fill="var(--map-badge)" stroke="${col}" stroke-width="1"${later ? ' stroke-dasharray="2 1.5"' : ''}/><text x="${bx}" y="${by + 3.1}" text-anchor="middle" font-size="9" font-weight="700" fill="${col}">${text}</text>`;
};
// ways out: every door and map edge, labelled with where it leads; tap one to open that map (or that place's page)
const SPOT_ARROW = { up: '↑', down: '↓', left: '←', right: '→', door: '' };
// (the map you came from goes along, so the new map opens scrolled to the way back)
// and the tile you step onto (ax,ay), so it opens centred on where you arrive, not on some other door to the same place
const spotExitHref = (e, from) => e.map ? spotHref(e.loc, 'map:' + e.map + (from ? '~' + from + (e.ax != null ? '~' + e.ax + ',' + e.ay : '') : '')) : e.loc ? `#/loc/${e.loc}` : '';
// an exit behind a badge guard, a locked door or a field move stays locked (dashed, not a link) until your game progress meets what
// it needs: the same check as the hatched areas
const spotExitLocked = e => !!e.lock && !(typeof needMet === 'function' && needMet(e.lock[1], e.lock[2]));
const spotExitName = e => (spotExitLocked(e) ? '🔒 ' : '') + (SPOT_ARROW[e.side] ? SPOT_ARROW[e.side] + ' ' : '') + e.to;
function spotExitBox(e, W, H) {
  const T = 8, full = spotExitName(e), text = full.length > 20 ? full.slice(0, 19) + '…' : full;
  const wd = 6 + text.length * 4.1, hh = 10;
  // just inside the edge it leads off, or just above the door
  let cx = e.x * T + 4, cy = e.side === 'down' ? H - hh / 2 - 1 : e.side === 'up' ? hh / 2 + 1 : e.y * T + 4 - (e.side === 'door' ? 9 : 0);
  if (e.side === 'left') cx = wd / 2 + 1; else if (e.side === 'right') cx = W - wd / 2 - 1;
  cx = Math.min(Math.max(cx, wd / 2 + 1), W - wd / 2 - 1); cy = Math.min(Math.max(cy, hh / 2 + 1), H - hh / 2 - 1);
  return { full, text, wd, hh, cx, cy };
}
function spotExitLabel(e, W, H, from) {
  const href = spotExitHref(e, from), { full, text, wd, hh, cx, cy } = spotExitBox(e, W, H);
  if (spotExitLocked(e)) {
    return `<g class="spotexit locked"><title>${esc(full)}: locked until you have ${esc(e.lock[1])}</title><rect x="${cx - wd / 2}" y="${cy - hh / 2}" width="${wd}" height="${hh}" rx="3" fill="var(--map-badge)" stroke="var(--map-later)" stroke-width=".8" stroke-dasharray="2 1.5"/><text x="${cx}" y="${cy + 2.6}" text-anchor="middle" font-size="7.2" font-weight="700" fill="var(--map-later)">${esc(text)}</text></g>`;
  }
  const g = `<title>${esc(full)}</title><rect x="${cx - wd / 2}" y="${cy - hh / 2}" width="${wd}" height="${hh}" rx="3" fill="var(--map-exit)" opacity=".92"/><text x="${cx}" y="${cy + 2.6}" text-anchor="middle" font-size="7.2" font-weight="700" fill="var(--map-exit-ink)">${esc(text)}</text>`;
  return href ? `<a href="${href}" class="spotexit">${g}</a>` : `<g class="spotexit">${g}</g>`;
}
// the same ways out as big buttons under the map, easier to tap on a phone
function spotExitList(m, first) {
  const ex = (m.exits || []).filter(e => !(first && spotExitLocked(e)));  // (First visit only fogs the way through a locked exit, like the hatched areas)
  if (!ex.length) return '';
  // one button per way out; a room with a dozen trapdoors or stairs to the same floor gets one button for that floor
  const n = {};
  for (const e of ex) if (e.map) n[e.map] = (n[e.map] || 0) + 1;
  const seen = new Set();
  const chips = ex.filter(e => { const k = e.map && n[e.map] > 3 ? 'm' + e.map : e.side + e.to; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(e => {
      const many = e.map && n[e.map] > 3, h = many ? spotHref(e.loc, 'map:' + e.map + '~' + m.map) : spotExitHref(e, m.map);
      const name = many ? e.to.replace(/ \((door \d+|\w+ part)\)$/, '') + ` (${n[e.map]} ways)` : spotExitName(e);
      if (spotExitLocked(e)) return `<span class="tag exitlink locked" style="opacity:.75;border-style:dashed" title="Locked until you have ${esc(e.lock[1])}">${esc(name)}</span>`;
      return h ? `<a class="tag catchlink exitlink" href="${h}">${esc(name)}</a>` : `<span class="tag exitlink">${esc(name)}</span>`;
    });
  const shut = [...new Map(ex.filter(spotExitLocked).map(e => [e.to + e.lock[1], e])).values()];
  const why = shut.length ? `<div class="spotzones"><b>Locked for now</b>${shut.map(e => `<div class="note"><span class="zonetag">${esc(e.lock[0])}</span> ${esc(e.to)}: ${esc(e.lock[1])}</div>`).join('')}</div>` : '';
  return `<div class="spotexits"><b>Ways in and out</b> <span class="note">· tap one to open that map</span><div>${chips.join(' ')}</div></div>${why}`;
}
// Layers: chips over the map turn each kind of marker on or off. Saved with your progress and synced.
const SPOT_LAYERS = [['items', 'Items'], ['hidden', 'Hidden items'], ['trainers', 'Trainers'], ['gifts', 'Gifts'], ['sight', 'Sight lines'],
  ['wild', 'Wild Pokémon areas'], ['wanted', 'Pokémon list and ★'], ['done', 'Show done']];
const SPOT_LAYER_ON = { items: true, hidden: true, trainers: true, gifts: true, sight: true, wild: false, wanted: true, later: true, done: false };
function spotLayers() {
  return { ...SPOT_LAYER_ON, ...pref('layers', {}) };
}
function spotLayerSet(k, on) {
  setPref('layers', { ...pref('layers', {}), [k]: on });
}
const spotLayerChips = lay => `<div class="chips spotlayers" role="group" aria-label="Show on the map">${SPOT_LAYERS.map(([k, n]) =>
  `<button type="button" class="chip${lay[k] ? ' on' : ''}" data-layer="${k}" aria-pressed="${lay[k] ? 'true' : 'false'}">${n}</button>`).join('')}</div>`;
// is this marker shown with these layers? (the one you opened always is)
function spotShown(kind, t, lay, done, target) {
  if (target && (t.id === target || kind + ':' + t.id === target)) return true;
  if (t.later && !lay.later) return false;
  if (done && !lay.done) return false;
  if (kind === 'item') return t.hidden ? lay.hidden : lay.items;
  if (kind === 'trainer') return lay.trainers;
  if (kind === 'gift') return lay.gifts;
  return true;
}
// wild Pokémon tiles, from the build: '1' land (grass, cave floor, deep sand), '2' water; run-length coded
function spotEnc(m) {
  if (m._enc !== undefined) return m._enc;
  let out = '';
  for (const r of (m.enc || '').split(',')) { if (!r) continue; const [c, n] = r.split('x'); out += c.repeat(+n); }
  return (m._enc = out.length === m.w * m.h ? out : '');
}
// Sight lines: the tiles a trainer sees, straight out each way they look, stopped by walls
function spotSight(m, tr) {
  // the build works out how far they see each way (stopped by walls, changes of height and other people): tr.rays
  if (tr.rays) return Object.entries(tr.rays).map(([f, n]) => ({ f, n }));
  const out = [], D = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
  for (const f of tr.face || '') {
    const [dx, dy] = D[f] || [0, 0];
    if (!dx && !dy) continue;
    let n = 0;
    for (let k = 1; k <= (tr.see || 0); k++) {
      const x = tr.x + dx * k, y = tr.y + dy * k;
      if (x < 0 || y < 0 || x >= m.w || y >= m.h || m.tiles[y * m.w + x] === '#') break;
      n = k;
    }
    if (n) out.push({ f, n });
  }
  return out;
}
const SPOT_WILD_METHODS = { 1: ['grass'], 2: ['surf', 'old-rod', 'good-rod', 'super-rod', 'dive'], rock: ['rock-smash'] };
// what kind of wild Pokémon tile is at x, y: 1 land, 2 water, rock (a rock to smash), or nothing
function spotTileKind(m, x, y) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null;
  if ((m.objects || []).some(([ox, oy, k]) => ox === x && oy === y && k === 'rock-smash')) return 'rock';
  const c = spotEnc(m)[y * m.w + x];
  return c === '1' || c === '2' ? c : null;
}
const SPOT_WILD_NAME = { 1: 'Grass and cave floor', 2: 'Water', rock: 'Rocks to smash' };
// the wild Pokémon on that kind of tile on this map (the place's list for this area, in the order the place page uses)
function spotWild(loc, m, kind) {
  const ms = SPOT_WILD_METHODS[kind] || [];
  const all = (loc.encounters || []).filter(e => ms.includes(e.method) && (typeof inVersion !== 'function' || inVersion(e)));
  const here = all.filter(e => !e.area || e.area === m.where);
  return here.length || m.where !== 'Outside' ? here : all;
}
// ---- wanted Pokémon: the ★ Next gym / Gym after next catches (shared/highvalue.js) that live on this map, until you
// catch them. Nothing is saved: it follows the Battle plan, the Team plan and your caught ticks. Catchable now
// shows as a pill on the grass or water they live in; the rest sits under "come back later" with what it needs.
const SPOT_KIND_WORDS = { 1: 'grass or cave floor', 2: 'water', rock: 'rocks to smash' };
// what a later wild Pokémon needs, worded as the place page words it
function spotEncNeed(e) {
  if (e.need) return typeof laterNeed === 'function' ? laterNeed(e.need) : e.need;
  if (typeof UNLOCK === 'object' && UNLOCK[e.method]) return UNLOCK[e.method].need;
  return 'a later point in the story';
}
function spotWanted(loc, m) {
  if (typeof highValue !== 'function') return [];
  const hv = highValue(), here = typeof stageOf === 'function' ? stageOf(loc.id) : 0, out = [];
  if (!hv.size) return out;
  for (const kind of ['1', '2', 'rock']) {
    if (kind !== 'rock' && !spotEnc(m).includes(kind)) continue;
    if (kind === 'rock' && !(m.objects || []).some(o => o[2] === 'rock-smash')) continue;
    const seen = new Set(), now = [], later = [];
    for (const e of spotWild(loc, m, kind)) {
      if (!hv.has(+e.dex) || (typeof isCaught === 'function' && isCaught(e.dex))) continue;
      const isLater = typeof encStage === 'function' && encStage(loc.id, e) > here;
      const key = e.dex + (isLater ? 'l' : 'n');
      if (seen.has(key)) continue;
      seen.add(key);
      (isLater ? later : now).push({ e, why: hv.get(+e.dex), need: isLater ? spotEncNeed(e) : '' });
    }
    // a Pokémon you can catch now is not also listed as a later chance
    const nowDex = new Set(now.map(x => x.e.dex));
    const laterOnly = later.filter(x => !nowDex.has(x.e.dex));
    if (now.length || laterOnly.length) out.push({ kind, now, later: laterOnly });
  }
  return out;
}
function spotKindCenter(m, kind) {
  const pts = [];
  if (kind === 'rock') for (const [x, y, k] of m.objects || []) { if (k === 'rock-smash') pts.push([x, y]); }
  else { const e = spotEnc(m); for (let i = 0; i < e.length; i++) if (e[i] === kind) pts.push([i % m.w, Math.floor(i / m.w)]); }
  if (!pts.length) return null;
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  // keep clear of every marker (items, trainers, gifts, doors, signs, people, one-offs, exits): prefer a tile with
  // nothing within one tile, then a free tile, then the nearest
  const occ = [...(m.items || []), ...(m.trainers || []), ...(m.gifts || []), ...(m.special || []), ...(m.exits || []).filter(e => e.x != null)].map(o => [o.x, o.y])
    .concat((m.doors || []).map(d => [d[0], d[1]]), (m.signs || []).map(d => [d[0], d[1]]), (m.objects || []).map(d => [d[0], d[1]]));
  const near = (p, r) => occ.some(o => Math.abs(o[0] - p[0]) <= r && Math.abs(o[1] - p[1]) <= r);
  const byDist = pts.slice().sort((a, b) => ((a[0] - cx) ** 2 + (a[1] - cy) ** 2) - ((b[0] - cx) ** 2 + (b[1] - cy) ** 2));
  return byDist.find(p => !near(p, 1)) || byDist.find(p => !near(p, 0)) || byDist[0];
}
// A small ★ badge (about a tile and a half across) on a free spot of the grass, water or rocks: the names are on the
// card under the map and on the sheet it opens, so nothing big covers the map
function spotWantedPills(m, loc, W, T) {
  let r = '';
  for (const w of spotWanted(loc, m)) {
    if (!w.now.length) continue;
    const c = spotKindCenter(m, w.kind);
    if (!c) continue;
    const names = [...new Set(w.now.map(x => x.e.name))], n = names.length, x = c[0] * T + 4, y = c[1] * T + 4;
    r += `<g class="spotwanted" data-wildpill="${w.kind}" role="button" aria-label="${esc(names.join(', '))}: wanted here"><title>${esc(names.join(', '))}: wanted for your next gyms. Tap to see.</title>
      <rect x="${x - 8}" y="${y - 8}" width="16" height="16" fill="transparent"/>
      <circle cx="${x}" cy="${y}" r="5.5" fill="var(--accent)" stroke="#fff" stroke-width="1"/>
      <text x="${x}" y="${y + 3.4}" text-anchor="middle" font-size="${n > 1 ? 7.5 : 9}" font-weight="800" fill="#fff">${n > 1 ? n + '★' : '★'}</text></g>`;
  }
  return r;
}
// one Pokémon row, as on the place page: caught box, ★ tag and Team plan / Battle plan reason, Pokémon page, Catch plan
function spotMonRow(locId, e, later, where) {
  const s = cur();
  const sub = [where, METHOD_LABEL[e.method] || e.method, e.levels && `Lv ${esc(e.levels)}`, e.rate && esc(e.rate), e.notes && esc(e.notes),
    later && esc(spotEncNeed(e))].filter(Boolean).join(' · ');
  return checkRow(`dex:${e.dex}`, s.caught[e.dex], `#${String(e.dex).padStart(3, '0')} ${esc(e.name)} ${typeof types === 'function' ? types(e.dex) : ''}`,
    sub + (typeof hvSub === 'function' ? hvSub(e.dex) : ''), (typeof hvTag === 'function' ? hvTag(e.dex) : '') + (typeof infoLink === 'function' ? infoLink(e.dex) : '') +
    (typeof catchLink === 'function' ? catchLink(locId, e.dex, e.method) : ''));
}
// the card under each map: what's wanted here, catchable now first, the rest as "come back later"
function spotWantedCard(m, loc) {
  if (!spotLayers().wanted) return '';
  const here = typeof stageOf === 'function' ? stageOf(loc.id) : 0, now = [], later = [], seen = new Set();
  for (const kind of ['1', '2', 'rock']) {
    if (kind !== 'rock' && !spotEnc(m).includes(kind)) continue;
    if (kind === 'rock' && !(m.objects || []).some(o => o[2] === 'rock-smash')) continue;
    for (const e of spotWild(loc, m, kind)) {
      const isLater = typeof encStage === 'function' && encStage(loc.id, e) > here, key = kind + e.dex + e.method + (e.levels || '') + isLater;
      if (seen.has(key)) continue;
      seen.add(key);
      (isLater ? later : now).push({ e, kind, hv: typeof highValue === 'function' && highValue().has(+e.dex) });
    }
  }
  if (!now.length && !later.length) return '';
  now.sort((a, b) => b.hv - a.hv);  // the ★ ones first
  const row = (x, l) => spotMonRow(loc.id, x.e, l, SPOT_KIND_WORDS[x.kind]);
  const wanted = now.filter(x => x.hv).length;
  return `<div class="card spotwantedcard"><b>Pokémon on this map</b>${wanted ? ` <span class="note">· ★ ${wanted} wanted for your next gyms</span>` : ''}
    ${now.map(x => row(x, false)).join('') || '<p class="note">Nothing to catch here on your first visit.</p>'}${later.length ? `<details class="later" data-sect><summary><h2>Come back later (${later.length})</h2></summary>${later.map(x => row(x, true)).join('')}</details>` : ''}
    <p class="note">Tick one when you've caught it: it's the same list as the place page. ★ comes from your Battle plan and Team plan.</p></div>`;
}
// Next stop: the first thing you haven't done yet, in the order you walk the place on a first visit
function spotDone(locId, loc, kind, t, checks) {
  if (kind === 'item') return !!checks[`${locId}:item:${t.id}`];
  if (kind === 'gift') return !!checks[`${locId}:gift:${t.id}`];
  const lt = (loc.trainers || []).find(x => x.id === t.id), tk = typeof trainerKey === 'function' ? trainerKey : (l, x) => `${l}:trainer:${x.id}`;
  return !!(lt && checks[tk(locId, lt)]);
}
function spotStops(m) {
  return [...m.items.map(t => ['item', t]), ...(m.gifts || []).map(t => ['gift', t]), ...(m.trainers || []).map(t => ['trainer', t])]
    .sort((a, b) => (a[1].w ?? 1e9) - (b[1].w ?? 1e9));
}
function spotNext(loc, maps, checks) {
  for (const m of maps) {
    const stops = spotStops(m).filter(([, t]) => !t.later);
    const i = stops.findIndex(([k, t]) => !spotDone(loc.id, loc, k, t, checks));
    if (i < 0) continue;
    const [kind, t] = stops[i], prev = i > 0 ? stops[i - 1][1] : null;
    return { m, kind, t, prev, steps: prev ? spotSteps(m, prev, t) : null };
  }
  return null;
}
// steps on foot between two spots (walls block; anything else counts as a step), next to them is close enough
function spotSteps(m, a, b) {
  const W = m.w, H = m.h, seen = new Uint8Array(W * H), q = [[a.x, a.y, 0]];
  seen[a.y * W + a.x] = 1;
  while (q.length) {
    const [x, y, d] = q.shift();
    if (Math.abs(x - b.x) + Math.abs(y - b.y) <= 1) return d;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      const tc = nx < 0 || ny < 0 || nx >= W || ny >= H ? '#' : m.tiles[ny * W + nx];
      if (tc === '#' || tc === 'w' || tc === 'f' || (tc === 'l' && dy !== 1) || (tc === '»' && dx !== 1) || (tc === '«' && dx !== -1) || (tc === '⌃' && dy !== -1) || seen[ny * W + nx]) continue;  // no swimming, ledges only the way they jump
      seen[ny * W + nx] = 1; q.push([nx, ny, d + 1]);
    }
  }
  return null;
}
const spotStopId = (kind, t) => kind === 'item' ? t.id : kind + ':' + t.id;
const spotStopName = (kind, t) => `${t.lbl || ''} ${t.name}`.trim();
function spotNextCard(loc, maps, checks, target) {
  const n = spotNext(loc, maps, checks);
  if (!n) return `<div class="card spotnext"><b>Next stop:</b> <span class="note">you've done everything here on a first visit.</span></div>`;
  const what = n.kind === 'trainer' ? 'Trainer' : n.kind === 'gift' ? 'Gift' : n.t.hidden ? 'Hidden item' : 'Item';
  const from = n.prev ? ` · ${n.steps == null ? 'past' : `about ${n.steps} step${n.steps === 1 ? '' : 's'} on from`} ${esc(spotStopName('', n.prev))}` : ' · the first thing you reach';
  const id = spotStopId(n.kind, n.t), here = target === id;
  return `<div class="card spotnext"><div><b>Next stop:</b> <b class="spotnum${n.kind === 'trainer' ? ' trainer' : ''}">${esc(n.t.lbl || '')}</b> ${esc(n.t.name)}</div>
    <p class="note">${what}${maps.length > 1 || n.m.where !== 'Outside' ? ' · ' + esc(n.m.where) : ''}${from}</p>
    ${here ? '' : `<a class="tag catchlink nextbtn" href="${spotHref(loc.id, id)}">Show next stop</a>`}</div>`;
}
function spotSvg(m, loc, target, checks, opts) {
  const lay = spotLayers();
  const T = 8, W = m.w * T, H = m.h * T, locId = loc.id, o = opts || spotOpts(), Z = spotZones(m, o.first);
  // with First visit only on, come-back-later things are left off (unless it's the one you opened)
  const hide = t => o.first && t.later && t.id !== target && 'trainer:' + t.id !== target && 'gift:' + t.id !== target;
  let r = '';
  // one rectangle per run of the same tile along a row
  for (let y = 0; y < m.h; y++) {
    let x = 0;
    while (x < m.w) {
      const c = m.tiles[y * m.w + x];
      let e = x + 1;
      while (e < m.w && m.tiles[y * m.w + e] === c) e++;
      if (SPOT_FILL[c]) r += `<rect x="${x * T}" y="${y * T}" width="${(e - x) * T}" height="${T}" fill="${SPOT_FILL[c]}"/>`;
      if ('→←↑↓'.includes(c)) for (let k = x; k < e; k++) r += `<text x="${k * T + 4}" y="${y * T + 6.5}" text-anchor="middle" font-size="7" font-weight="700" fill="var(--map-spin-ink)">${c}</text>`;
      if (c === 'S') for (let k = x; k < e; k++) r += `<rect x="${k * T + 2}" y="${y * T + 2}" width="4" height="4" fill="var(--map-spin-ink)"/>`;
      // ledges: one arrow each, the way you can jump (down, right, left or up)
      const LD = { l: 'l3 4l3-4', '»': 'l4 3l-4 3', '«': 'm4 0l-4 3l4 3', '⌃': 'm3 0l3 4m-6 0l3-4' };
      if (LD[c]) for (let k = x; k < e; k++) r += `<path d="M${k * T + (c === '»' ? 2 : c === '«' ? 1 : 1)} ${y * T + 2}${LD[c]}" fill="none" stroke="var(--map-ink)" stroke-width="1"/>`;
      x = e;
    }
  }
  r += Z.under;
  if (o.route) r += spotRoute(m);
  for (const [x, y] of m.doors) r += `<rect x="${x * T + 1}" y="${y * T + 1}" width="6" height="6" rx="1" fill="var(--map-door)"/>`;
  for (const [x, y] of m.signs) r += `<rect x="${x * T + 2}" y="${y * T + 2}" width="4" height="4" fill="var(--map-sign)"/>`;
  for (const [x, y, k] of m.objects) {
    const cx = x * T + 4, cy = y * T + 4;
    if (k === 'cut') r += `<path d="M${cx} ${cy - 4}l4 7h-8z" fill="var(--map-tree)"/>`;
    else if (k === 'rock-smash' || k === 'strength') r += `<circle cx="${cx}" cy="${cy}" r="3.5" fill="var(--map-rock)"/>`;
    else r += spotPerson(cx, cy, 'var(--map-person)');
  }
  // wild Pokémon areas: a dotted wash over every tile where they can appear (tap one to see what lives there)
  const enc = spotEnc(m);
  if (lay.wild && enc) for (let y = 0; y < m.h; y++) {
    let x = 0;
    while (x < m.w) {
      const c = enc[y * m.w + x];
      let e = x + 1;
      while (e < m.w && enc[y * m.w + e] === c) e++;
      if (c === '1' || c === '2') r += `<rect class="spotwild" x="${x * T}" y="${y * T}" width="${(e - x) * T}" height="${T}" fill="url(#sp-wild${c})"/>`;
      x = e;
    }
  }
  // special ground: deep water you can Dive in, Mach Bike slopes, Acro Bike rails (plain tinted strips over the tiles)
  for (const [x, y, n, k] of m.ground || []) r += `<rect x="${x * T}" y="${y * T}" width="${n * T}" height="${T}" fill="${SPOT_ZONE[k][0]}" opacity=".55"/>`;
  // one-off battles and berry trees: plain coloured shapes (a star, a berry), numbered by nothing: tap for the note
  for (const sp of m.special || []) {
    const cx = sp.x * T + 4, cy = sp.y * T + 4, col = sp.later ? 'var(--map-special-later)' : 'var(--map-special)';
    r += `<g class="spotspecial"><title>${esc(spotSpecialText(sp))}</title>` + (sp.k === 'berry'
      ? `<circle cx="${cx}" cy="${cy}" r="3" fill="var(--map-berry)" stroke="var(--map-ink)" stroke-width=".5"${sp.later ? ' stroke-dasharray="1.5 1"' : ''}/><path d="M${cx} ${cy - 3}q2-2 3-1" fill="none" stroke="var(--map-tree)" stroke-width="1"/>`
      : `<path d="M${cx} ${cy - 5}l1.5 3.4 3.7.4-2.8 2.5.8 3.7-3.2-1.9-3.2 1.9.8-3.7-2.8-2.5 3.7-.4z" fill="${col}" stroke="var(--map-ink)" stroke-width=".5"${sp.later ? ' stroke-dasharray="1.5 1"' : ''}/>`) + '</g>';
  }
  const trainers = (loc.trainers || []), tk = typeof trainerKey === 'function' ? trainerKey : (l, t) => `${l}:trainer:${t.id}`;
  const L = spotLabels(m);
  // sight lines: a soft strip out from each trainer you haven't beaten, as far as they can see
  if (lay.sight && lay.trainers) for (const tr of L.trainers) {
    const t = trainers.find(x => x.id === tr.id);
    if ((t && checks[tk(locId, t)]) || !spotShown('trainer', tr, lay, false, target)) continue;
    for (const { f, n } of spotSight(m, tr)) {
      const x0 = f === 'l' ? tr.x - n : f === 'r' ? tr.x + 1 : tr.x, y0 = f === 'u' ? tr.y - n : f === 'd' ? tr.y + 1 : tr.y;
      const wd = f === 'l' || f === 'r' ? n : 1, ht = f === 'u' || f === 'd' ? n : 1;
      r += `<rect class="spotsight" x="${x0 * T + 1}" y="${y0 * T + 1}" width="${wd * T - 2}" height="${ht * T - 2}" rx="2" fill="var(--map-trainer)" fill-opacity=".22" stroke="var(--map-trainer)" stroke-opacity=".55" stroke-width=".6" stroke-dasharray="2 1.5"/>`;
    }
  }
  let badges = '';
  for (const tr of L.trainers) {
    if (hide(tr)) continue;
    const id = 'trainer:' + tr.id, t = trainers.find(x => x.id === tr.id);
    const done = t && checks[tk(locId, t)], cx = tr.x * T + 4, cy = tr.y * T + 4;
    if (!spotShown('trainer', tr, lay, false, target)) continue;  // beaten trainers stay, in grey
    r += `<a href="${spotHref(locId, id)}" data-sheet="${esc(id)}"><title>${esc(tr.name)}${done ? ' (beaten)' : ''}</title><rect x="${tr.x * T - 4}" y="${tr.y * T - 4}" width="16" height="16" fill="transparent"/>${spotPerson(cx, cy, done ? 'var(--map-done)' : 'var(--map-trainer)', true)}</a>`;
    badges += `<a href="${spotHref(locId, id)}" data-sheet="${esc(id)}">${spotBadge(cx, cy, W, tr.label, done ? 'var(--map-done)' : 'var(--map-trainer)', tr.later)}</a>`;
  }
  for (const it of L.items) {
    const cx = it.x * T + 4, cy = it.y * T + 4, done = checks[`${locId}:item:${it.id}`];
    // found items disappear (unless it's the one you opened, or Show done is on: then they're grey)
    if (!spotShown('item', it, lay, done, target) || hide(it)) continue;
    const col = done ? 'var(--map-done)' : 'var(--map-item)';
    r += `<a href="${spotHref(locId, it.id)}"><title>${esc(it.name)}${it.hidden ? ' (hidden)' : ''}${done ? ' (found)' : ''}</title><rect x="${it.x * T - 4}" y="${it.y * T - 4}" width="16" height="16" fill="transparent"/>` + (it.hidden
      ? `<rect x="${cx - 3}" y="${cy - 3}" width="6" height="6" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="${col}" stroke-width="1.8"/>`
      : spotBall(cx, cy, col)) + '</a>';
    badges += `<a href="${spotHref(locId, it.id)}">${spotBadge(cx, cy, W, it.label, 'var(--map-ink)', it.later)}</a>`;
  }
  // people who give you something: one marker each, gone once you have everything they give
  const givers = {};
  for (const g of L.gifts) if (!hide(g)) (givers[g.x + ',' + g.y] ||= []).push(g);
  for (const gs of Object.values(givers)) {
    const g = gs[0], cx = g.x * T + 4, cy = g.y * T + 4, id = 'gift:' + g.id;
    const gdone = gs.every(x => checks[`${locId}:gift:${x.id}`]);
    if (!gs.some(x => spotShown('gift', x, lay, gdone, target))) continue;
    r += `<a href="${spotHref(locId, id)}"><title>${esc(gs.map(x => x.name).join(', '))}${g.from ? ` (from ${esc(g.from)})` : ''}</title><rect x="${g.x * T - 4}" y="${g.y * T - 4}" width="16" height="16" fill="transparent"/>${spotPerson(cx, cy, 'var(--map-gift)', true)}${spotBall(cx + 4, cy + 3, 'var(--map-item)')}</a>`;
    if (g.label) badges += `<a href="${spotHref(locId, id)}">${spotBadge(cx, cy, W, g.label, 'var(--map-ink)', g.later)}</a>`;
  }
  if (lay.wanted) badges += spotWantedPills(m, loc, W, T);
  badges = Z.over + badges;
  for (const e of m.exits || []) if (!(o.first && spotExitLocked(e))) badges += spotExitLabel(e, W, H, m.map);
  // a puzzle's route (pz:<map>:<n>): the line you follow, with numbered stops where you slide or change direction
  const pz = target?.startsWith('pz:') && target.split(':')[1] === m.map ? (m.puzzles || [])[+target.split(':')[2]] : null;
  if (pz) badges += spotPuzzleRoute(pz, T);
  // came here through a door or edge: circle the way back
  const [, back, arr] = target?.startsWith('map:') ? target.split('~') : [];
  const at = arr && arr.split(',').map(Number);
  const t = spotFind(m, target) || (at && at.length === 2 && !at.some(isNaN) ? { x: at[0], y: at[1] } : back && (m.exits || []).find(e => e.map === back));
  if (t) {
    const cx = t.x * T + 4, cy = t.y * T + 4;
    r += `<circle cx="${cx}" cy="${cy}" r="13" fill="none" stroke="var(--map-target)" stroke-width="3" class="spotpulse"/>
      <line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="var(--map-target)" stroke-width=".6" stroke-dasharray="2 3"/>
      <line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke="var(--map-target)" stroke-width=".6" stroke-dasharray="2 3"/>`;
  }
  // at least 7px a tile on a phone, so a wide map scrolls sideways instead of shrinking
  const V = spotView0(m), minW = Math.min((V[2] - V[0]) * 7, 2000);
  return `${spotTools(m)}<div class="spotwrap" data-map="${esc(m.map)}"><svg class="spotmap" data-map="${esc(m.map)}" viewBox="${V[0] * T} ${V[1] * T} ${(V[2] - V[0]) * T} ${(V[3] - V[1]) * T}" data-minw="${minW}" style="min-width:${minW}px" role="img" aria-label="Map of ${esc(m.where)}">
    ${SPOT_DEFS}<rect width="${W}" height="${H}" fill="var(--map-floor)"/>${r}${badges}</svg></div>${spotExitList(m, o.first)}${spotPuzzleList(m, locId, target)}${spotZoneList(m, o.first, o.route)}${spotKey(m, loc, target, checks, o)}`;
}
// the key under a map: each number or letter, what it is, and a box to tick it off (tap the name to circle it)
function spotKey(m, loc, target, checks, opts) {
  const first = opts?.first;
  const L = spotLabels(m), locId = loc.id, tk = typeof trainerKey === 'function' ? trainerKey : (l, t) => `${l}:trainer:${t.id}`;
  const rows = [], laterRows = [];
  // items and gifts together, in number order
  const got = [...L.items.map(it => ({ it })), ...L.gifts.map(g => ({ g }))].sort((a, b) => ((a.it || a.g).o ?? 1e9) - ((b.it || b.g).o ?? 1e9));
  for (const { it, g } of got) {
    if (g) {
      const k = `${locId}:gift:${g.id}`, lg = (loc.gifts || []).find(x => x.id === g.id);
      if (checks[k] && 'gift:' + g.id !== target) continue;  // gifts you have leave the key too
      (lg?.later ? laterRows : rows).push(checkRow(k, checks[k], `<b class="spotnum">${g.label}</b> ${esc(g.name)}`, (g.from ? `Gift from ${esc(g.from)}` : 'Gift') + (lg?.later && lg.need ? ` · needs ${esc(lg.need)}` : ''), `<a class="info" href="${spotHref(locId, 'gift:' + g.id)}">ⓘ</a>`));
      continue;
    }
    const k = `${locId}:item:${it.id}`;
    if (checks[k] && it.id !== target) continue;  // found items leave the key too
    const li = loc.items.find(x => x.id === it.id);
    (li?.later ? laterRows : rows).push(checkRow(k, checks[k], `<b class="spotnum">${it.label}</b> ${esc(it.name)}`, (it.hidden ? 'Hidden item' : 'Item ball') + (li?.later && li.need ? ` · needs ${esc(li.need)}` : ''), `<a class="info" href="${spotHref(locId, it.id)}">ⓘ</a>`));
  }
  for (const tr of L.trainers) {
    const t = (loc.trainers || []).find(x => x.id === tr.id);
    if (!t) continue;
    const k = tk(locId, t);
    (t.later ? laterRows : rows).push(checkRow(k, checks[k], `<b class="spotnum trainer">${tr.label}</b> ${esc(tr.name)}`, (checks[k] ? 'Trainer · beaten' : 'Trainer') + (t.later && t.reach ? ` · needs ${esc(t.reach)}` : ''), `<a class="info" href="${spotHref(locId, 'trainer:' + tr.id)}">ⓘ</a>`));
  }
  // one-off battles and berry trees have nothing to tick here: listed so they can be found on the map
  for (const sp of m.special || []) (sp.later ? laterRows : rows).push(`<div class="row spotspecialrow"><div class="rowbody"><b>${sp.k === 'berry' ? '●' : '★'} ${esc(sp.name)}</b><span class="sub">${esc(sp.note)}${sp.need ? ` · needs ${esc(sp.need)}` : ''}</span></div></div>`);
  const n = rows.length + laterRows.length;
  return n ? `<details class="spotkey"${target ? '' : ' open'}><summary>Key: ${n} on this map</summary>${rows.join('') || '<p class="note">Nothing left here on your first visit.</p>'}${laterRows.length
    ? first ? `<p class="note spotlater">${laterRows.length} more to come back for later: switch off First visit only to see them.</p>`
      : `<div class="spotlater"><b>Come back later (${laterRows.length})</b><span class="note"> · dashed labels on the map</span></div>${laterRows.join('')}` : ''}</details>` : '';
}
// ---- puzzle solutions (scripts/puzzles.py): ice you slide on, thin ice, cracked floors, spin tiles
const PZ_KIND = { warp: 'Warp pads', boulder: 'Boulders', ice: 'Ice floor', spin: 'Spinning tiles', thin: 'Thin ice', cracked: 'Cracked floor', maze: 'Maze', buttons: 'Buttons and doors' };
const PZ_ARROW = { U: '↑', D: '↓', L: '←', R: '→' };
// what a puzzle gets you to, in words: the item, or the place the nearest way out leads
function spotPzGoal(m, p) {
  if (p.name) return p.name;
  if (p.goal === 'stairs') return 'the stairs up';
  const e = (m.exits || []).find(x => Math.abs(x.x - p.to[0]) + Math.abs(x.y - p.to[1]) <= 1);
  return e ? e.to : 'the way out';
}
function spotPzFrom(m, p) {
  const e = (m.exits || []).find(x => Math.abs(x.x - p.from[0]) + Math.abs(x.y - p.from[1]) <= 1);
  return e ? e.to : 'where you come in';
}
const spotPzTitle = (m, p) => `${PZ_KIND[p.kind] || 'Puzzle'}: from ${spotPzFrom(m, p)} to ${spotPzGoal(m, p)}`;
function spotPuzzleList(m, locId, target) {
  const ps = m.puzzles || [];
  if (!ps.length) return '';
  return `<div class="spotpuzzles"><b>Puzzle solutions</b> <span class="note">· tap one to draw its route</span><div>${ps.map((p, i) => {
    const t = `pz:${m.map}:${i}`;
    return `<a class="tag catchlink pzlink${target === t ? ' on' : ''}" href="${spotHref(locId, t)}">${esc(spotPzTitle(m, p))}</a>`;
  }).join(' ')}</div></div>`;
}
// the route as a line with an arrowhead on each leg; numbered dots where a slide stops
function spotPuzzleRoute(p, T) {
  const c = q => [q[0] * T + 4, q[1] * T + 4];
  if (p.pushes) {  // boulders: an arrow from where each one is to where it ends up, numbered in the order you push them
    let r = '';
    let grp = 0;
    p.pushes.forEach((u, i) => {
      const prev = p.pushes[i - 1], more = prev && prev.dir === u.dir && prev.to[0] === u.boulder[0] && prev.to[1] === u.boulder[1] && !prev.hole;  // one boulder, same way: one step in the list
      if (!more) grp++;
      const a = c(u.boulder), b = c(u.to), dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
      r += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="var(--map-puzzle)" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M${b[0]} ${b[1]}l${-dy * 2.8 - dx * 3.8} ${dx * 2.8 - dy * 3.8}M${b[0]} ${b[1]}l${dy * 2.8 - dx * 3.8} ${-dx * 2.8 - dy * 3.8}" stroke="var(--map-puzzle)" stroke-width="2.2" stroke-linecap="round" fill="none"/>
        ${more ? '' : `<circle cx="${a[0]}" cy="${a[1]}" r="3.6" fill="var(--map-puzzle)" stroke="#fff" stroke-width=".8"/><text x="${a[0]}" y="${a[1] + 2.2}" text-anchor="middle" font-size="5.6" font-weight="700" fill="#fff">${grp}</text>`}`;
    });
    const s0 = c(p.from);
    return r + `<circle cx="${s0[0]}" cy="${s0[1]}" r="4.2" fill="var(--map-puzzle)" stroke="#fff" stroke-width="1"/><text x="${s0[0]}" y="${s0[1] + 2.4}" text-anchor="middle" font-size="6.5" font-weight="700" fill="#fff">S</text>`;
  }
  if (p.jumps) {  // warp pads: walk in solid, jump in dashed, with a ring on each pad you step on
    const J = new Set(p.jumps), P = p.path.map(c);
    let r = '';
    for (let i = 1; i < P.length; i++) {
      const jump = J.has(i - 1);
      r += `<line x1="${P[i - 1][0]}" y1="${P[i - 1][1]}" x2="${P[i][0]}" y2="${P[i][1]}" stroke="var(--map-puzzle)" stroke-width="${jump ? 1.6 : 2.2}" stroke-linecap="round"${jump ? ' stroke-dasharray="3 3"' : ''}/>`;
      if (jump) r += `<circle cx="${P[i - 1][0]}" cy="${P[i - 1][1]}" r="4.6" fill="none" stroke="var(--map-puzzle)" stroke-width="1.6"/><circle cx="${P[i][0]}" cy="${P[i][1]}" r="4.6" fill="none" stroke="var(--map-puzzle)" stroke-width="1.6"/>`;
    }
    const s0 = P[0], e0 = P[P.length - 1];
    return r + `<circle cx="${s0[0]}" cy="${s0[1]}" r="4.2" fill="var(--map-puzzle)" stroke="#fff" stroke-width="1"/><text x="${s0[0]}" y="${s0[1] + 2.4}" text-anchor="middle" font-size="6.5" font-weight="700" fill="#fff">S</text><circle cx="${e0[0]}" cy="${e0[1]}" r="3.8" fill="var(--map-puzzle)" stroke="#fff" stroke-width=".8"/><text x="${e0[0]}" y="${e0[1] + 2.3}" text-anchor="middle" font-size="6" font-weight="700" fill="#fff">★</text>`;
  }
  const pts = p.path.map(c), slide = !!p.stops, stops = slide ? [0, ...p.marks] : pts.map((_, i) => i).filter(i => i === 0 || i === pts.length - 1);
  let r = `<polyline points="${pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="var(--map-puzzle)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" opacity=".9"/>`;
  const arrow = (a, q) => {
    const dx = Math.sign(q[0] - a[0]), dy = Math.sign(q[1] - a[1]);
    return `<path d="M${q[0]} ${q[1]}l${-dy * 2.6 - dx * 3.6} ${dx * 2.6 - dy * 3.6}M${q[0]} ${q[1]}l${dy * 2.6 - dx * 3.6} ${-dx * 2.6 - dy * 3.6}" stroke="var(--map-puzzle)" stroke-width="2" stroke-linecap="round" fill="none"/>`;
  };
  // arrowheads along the way (every few tiles on a long walk)
  for (let i = 1; i < pts.length; i++) if (i % (slide ? 3 : 4) === 0 && !stops.includes(i)) r += arrow(pts[i - 1], pts[i]);
  stops.forEach((i, n) => {
    const q = pts[i];
    if (i === 0) { r += `<circle cx="${q[0]}" cy="${q[1]}" r="4.2" fill="var(--map-puzzle)" stroke="#fff" stroke-width="1"/><text x="${q[0]}" y="${q[1] + 2.4}" text-anchor="middle" font-size="6.5" font-weight="700" fill="#fff">S</text>`; return; }
    if (i > 0) r += arrow(pts[i - 1], q);
    const last = i === pts.length - 1;
    r += `<circle cx="${q[0]}" cy="${q[1]}" r="3.8" fill="var(--map-puzzle)" stroke="#fff" stroke-width=".8"/><text x="${q[0]}" y="${q[1] + 2.3}" text-anchor="middle" font-size="6" font-weight="700" fill="#fff">${last ? '★' : n}</text>`;
  });
  return r;
}
// the written steps for a puzzle, under its map
function spotPuzzleCard(m, p) {
  const how = {
    warp: 'Stepping on a warp pad puts you on its partner pad elsewhere in the room. The solid line is walking, the dashed line a jump from one ringed pad to the next; walking onto a pad always jumps, so go round the ones that are not on the route.',
    ice: 'Ice keeps you sliding the way you stepped until something stops you. Press one direction and let go: you stop at each numbered dot.',
    spin: 'The arrows push you along until a stop square or a wall. Step on one and let it carry you: you stop at each numbered dot.',
    thin: 'Each thin ice square cracks when you step on it and breaks the second time: walk every square of a patch exactly once, never back over one. The stairs only appear once enough ice has been walked (the next patch up opens after each full patch).',
    boulder: 'Walk into a boulder to push it one square (Strength). Each numbered arrow shows where a boulder starts and where it ends up; do them in order. A boulder never moves into a wall, another boulder or a doorway, so push it only the way shown.',
    maze: 'A plain maze: follow the line. Trees on the way need Cut (face the tree and press A). The end door opens with A from the square in front of it.',
    buttons: 'Floor buttons open or swing the doors (the line goes through doors drawn as walls once the button before it is pressed). Stepping on a button always presses it, so follow the line exactly, in order. Rocks on the way need Rock Smash.',
    cracked: 'Each cracked floor square breaks after you step on it, and only the Mach Bike at top speed (hold B) gets you across without dropping through. Never ride back over a square, and keep off the holes already in the floor.'
  }[p.kind] || '';
  return `<div class="card spotpuzzle"><div class="spothead"><b>${esc(spotPzTitle(m, p))}</b></div><p class="note">${esc(how)}</p>
    <ol class="pzsteps">${p.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol></div>`;
}
const spotFind = (m, target) => !target || target.startsWith('map:') || target.startsWith('pz:') ? null : target.startsWith('trainer:') ? (m.trainers || []).find(t => 'trainer:' + t.id === target)
  : target.startsWith('gift:') ? (m.gifts || []).find(g => 'gift:' + g.id === target) : m.items.find(i => i.id === target);
// where it is in words, from the nearest door or sign
function spotWords(m, t) {
  const marks = [...m.doors.map(p => [...p, 'door']), ...m.signs.map(p => [...p, 'sign'])];
  if (!marks.length) return '';
  const [x, y, k] = marks.reduce((a, b) => Math.abs(b[0] - t.x) + Math.abs(b[1] - t.y) < Math.abs(a[0] - t.x) + Math.abs(a[1] - t.y) ? b : a);
  const dx = t.x - x, dy = t.y - y;
  if (!dx && !dy) return `Right on the ${k}.`;
  const parts = [dy && `${Math.abs(dy)} step${Math.abs(dy) > 1 ? 's' : ''} ${dy > 0 ? 'down' : 'up'}`, dx && `${Math.abs(dx)} step${Math.abs(dx) > 1 ? 's' : ''} ${dx > 0 ? 'right' : 'left'}`].filter(Boolean);
  return `About ${parts.join(' and ')} from the nearest ${k === 'door' ? 'doorway or exit' : 'sign'} (as the map is drawn: up is north).`;
}
const SPOT_LEGEND = `<div class="card spotlegend"><span><i style="background:var(--map-target)"></i>Selected</span><span><i class="dia"></i>Hidden item</span><span><i class="dot"></i>Item ball</span>
    <span><i class="dot" style="background:var(--map-gift)"></i>Gives you something</span><span><i class="dot" style="background:var(--map-trainer)"></i>Trainer</span><span><i class="dot" style="background:var(--map-done)"></i>Beaten trainer</span><span><i class="dot" style="background:var(--map-person)"></i>Other person</span>
    <span><i style="background:var(--map-grass)"></i>Tall grass</span><span><i style="background:var(--map-water)"></i>Water</span><span><i style="background:var(--map-wall)"></i>Wall, tree or rock</span>
    <span><i style="background:var(--map-door)"></i>Door or exit</span><span><i style="background:var(--map-exit)"></i>Where a way out leads (tap it)</span><span><i style="background:var(--map-sign)"></i>Sign</span><span><i style="background:var(--map-ledge)"></i>Ledge (arrow: the way you can jump)</span>
    <span><i class="sight"></i>Trainer can see you here</span><span><i class="wild"></i>Wild Pokémon (tap to see which)</span>
    <span data-sp="puzzle"><i style="background:var(--map-puzzle)"></i>Puzzle route</span><span data-sp="thin"><i style="background:var(--map-thin)"></i>Thin ice</span><span data-sp="crackedfloor"><i style="background:var(--map-crack)"></i>Cracked floor</span><span data-sp="hole"><i style="background:var(--map-hole)"></i>Hole</span><span><i class="tri"></i>Tree to Cut</span><span><i class="dot" style="background:var(--map-rock)"></i>Rock or boulder</span>
    <span data-sp="wanted"><i class="wantedkey"></i>★ Wanted Pokémon (catchable now, for your next gyms)</span>
    <span data-sp="mon"><i class="star"></i>One-off battle (legendary, hidden or disguised Pokémon)</span><span data-sp="berry"><i class="dot" style="background:var(--map-berry)"></i>Berry tree or soft soil</span>
    <span data-sp="d"><i style="background:var(--map-dive)"></i>Dive spot (deep water)</span><span data-sp="m"><i style="background:var(--map-mach)"></i>Mach Bike slope</span><span data-sp="r"><i style="background:var(--map-acro)"></i>Acro Bike rail or slope</span>
    <span><i class="hatch"></i>Come back later (the label says what it needs)</span><span><i class="route"></i>The way through on a first visit (a second line labelled "from…" is a later trip, from where you come back in)</span></div>`;
// Things on the map follow your game progress: what the page lists as later (applyProgress) is what the map shows as
// later, and one-off battles and berry trees open once their need is met.
function spotSync(d, loc) {
  const by = {};
  for (const k of ['items', 'gifts', 'trainers']) for (const x of loc[k] || []) by[k + ':' + x.id] = x;
  for (const m of d.maps) {
    for (const k of ['items', 'gifts', 'trainers']) for (const x of m[k] || []) {
      if (x.later0 === undefined) x.later0 = !!x.later;
      const t = by[k + ':' + x.id];
      if (t) x.later = t.later ? true : undefined; else if (x.later0 && typeof needMet === 'function' && x.need && needMet(x.need)) x.later = undefined;
      if (!x.later) delete x.later;
    }
    for (const sp of m.special || []) {
      if (sp.later0 === undefined) sp.later0 = !!sp.later;
      sp.later = sp.later0 && !(typeof needMet === 'function' && needMet(sp.need, sp.after)) ? true : undefined;
      if (!sp.later) delete sp.later;
    }
  }
}
async function renderSpot(locId, target) {
  const loc = state.locations[locId];
  if (!loc) return renderHome();
  setHeader(loc.name, true, 'routes');
  view.innerHTML = '<div class="card"><p class="note">Loading the map…</p></div>';
  let d;
  try { d = await spotData(locId); } catch (e) { view.innerHTML = '<div class="card"><p class="note">This map isn\'t available offline yet. Open it once while online.</p></div>'; return; }
  if (!location.hash.startsWith(`#/spot/${locId}`)) return;  // moved on while it loaded
  spotSync(d, loc);
  if (target === 'all') target = null;
  const s = cur();
  const [mapT, cameFrom, arrive] = target?.startsWith('map:') ? target.slice(4).split('~') : target?.startsWith('pz:') ? [target.split(':')[1]] : [];
  const one = mapT ? d.maps.find(m => m.map === mapT) : null;
  if ((target?.startsWith('map:') || target?.startsWith('pz:')) && !one) target = null;  // a map that isn't drawn any more: show them all
  const maps = one ? [one] : target ? d.maps.filter(m => spotFind(m, target)) : d.maps;
  const arr = arrive && arrive.split(',').map(Number);
  const m0 = maps[0], t0 = one ? (arr && arr.length === 2 && !arr.some(isNaN) ? { x: arr[0], y: arr[1] } : (one.exits || []).find(e => e.map === cameFrom)) : m0 && spotFind(m0, target);
  let html = '', after = '';
  if (one) {
    html += `<div class="card"><div class="spothead"><b>${esc(one.where === 'Outside' ? loc.name : `${loc.name}: ${one.where}`)}</b></div><p class="note">Numbers are things to collect and letters are trainers. Labels at the edges and doors say where each way out leads: tap one to go there. Tap grass, water or cave floor to see the wild Pokémon there.</p></div>`;
    const pzi = target?.startsWith('pz:') ? (one.puzzles || [])[+target.split(':')[2]] : null;
    if (pzi) after = spotPuzzleCard(one, pzi);
  } else if (target?.startsWith('trainer:')) {
    const t = (loc.trainers || []).find(x => 'trainer:' + x.id === target);
    // the map first, then the full trainer card (team, counters) under it
    if (t) after = trainerCard(t, battleStage(t, locId), { loc: locId, open: false }).replace(/<a class="tag catchlink spotlink"[^>]*>Show on map<\/a>/, '');
    html += `<div class="card"><div class="spothead"><b>${esc(t0?.name || 'Trainer')}</b></div>${m0 && t0 ? `<p class="note">${esc(m0.where)} · ${spotWords(m0, t0)}</p>` : ''}</div>`;
  } else if (target?.startsWith('gift:')) {
    const g = (loc.gifts || []).find(x => 'gift:' + x.id === target);
    if (g) {
      const k = `${locId}:gift:${g.id}`;
      html += `<div class="card"><div class="spothead"><b>${esc(g.name)}</b>${g.from ? ` · from ${esc(g.from)}` : ''}</div>
        <p class="note">${esc(m0 ? m0.where : g.where)}${g.later && g.need ? ` · Come back later: ${esc(g.need)}` : ''}</p>${m0 && t0 ? `<p class="note">${spotWords(m0, t0)}</p>` : ''}
        ${checkRow(k, s.checks[k], 'Got it', 'Tick it off once you have it')}</div>`;
    }
  } else if (target) {
    const it = loc.items.find(i => i.id === target);
    if (it) {
      const k = `${locId}:item:${it.id}`;
      html += `<div class="card"><div class="spothead"><b>${esc(it.name)}</b> · ${it.hidden ? 'hidden: press A facing that tile, or use the Itemfinder' : 'on the ground (an item ball)'}</div>
        <p class="note">${esc(m0 ? m0.where : it.where)}${it.later && it.need ? ` · Come back later: ${esc(it.need)}` : ''}</p>${m0 && t0 ? `<p class="note">${spotWords(m0, t0)}</p>` : ''}
        ${checkRow(k, s.checks[k], 'Found it', it.hidden ? 'Tick it off once you have picked it up' : 'Tick it off once you have it')}</div>`;
    }
  } else {
    const ni = d.maps.reduce((a, m) => a + m.items.filter(i => !s.checks[`${locId}:item:${i.id}`]).length, 0), nt = d.maps.reduce((a, m) => a + (m.trainers || []).length, 0);
    const ng = d.maps.reduce((a, m) => a + (m.gifts || []).filter(g => !s.checks[`${locId}:gift:${g.id}`]).length, 0);
    html += `<div class="card"><p class="note">${ni} item${ni === 1 ? '' : 's'} left to find, ${ng ? `${ng} gift${ng === 1 ? '' : 's'} to collect, ` : ''}and ${nt} trainer${nt === 1 ? '' : 's'} here. Numbers are things to collect and letters are trainers, in the order the ${esc(loc.name)} page lists them. Things you tick off disappear from the map. Tap any marker for details, grass, water or cave floor to see the wild Pokémon there, or a label at a door or edge to go where it leads.</p></div>`;
  }
  // layer chips, and the next thing to do here in walk order
  html += spotLayerChips(spotLayers()) + spotNextCard(loc, d.maps, s.checks, target);
  spotCur = { locId, maps: d.maps };
  const opts = spotOpts();
  if (maps.some(m => m.zones || m.route)) html += spotOptsHtml(opts);
  for (const m of maps) html += `${maps.length > 1 || !target ? `<h2 id="map-${esc(m.map)}">${esc(m.where)}</h2>` : ''}<div class="card spotcard" data-map="${esc(m.map)}">${spotSvg(m, loc, target, s.checks, opts)}</div>${spotWantedCard(m, loc)}`;
  const has = new Set(d.maps.flatMap(m => [...(m.special || []).map(x => x.k), ...(m.ground || []).map(z => z[3]), ...(m.puzzles || []).length ? ['puzzle'] : [], ...m.tiles.includes('t') ? ['thin'] : [], ...m.tiles.includes('k') ? ['crackedfloor'] : [], ...m.tiles.includes('o') ? ['hole'] : []]));  // only what these maps show
  has.add('wanted');
  html += after + SPOT_LEGEND.replace(/<span data-sp="(\w+)">.*?<\/span>/g, (all, k) => has.has(k) ? all : '') + `<p class="note">Drawn from the game's map data. ${target ? `<a href="#/spot/${locId}/all">Whole map of ${esc(loc.name)}</a> · ` : ''}<a href="#/loc/${locId}">Back to ${esc(loc.name)}</a></p>`;
  view.innerHTML = html;
  // a big map scrolls inside its box: centre the selected marker there, and keep the page itself at the top
  // a trainer card you had open over the map stays open when the page redraws (after ticking a box)
  if (spotSheet && spotSheet.hash === location.hash) spotSheetOpen(locId, spotSheet.id, true);
  else spotSheet = null;
  // zoom and full screen: the same zoom, scroll and full screen come back when the page redraws (after ticking a box)
  if (spotFull && !maps.some(m => m.map === spotFull)) spotFull = maps.length === 1 ? maps[0].map : null;
  let restored = false;
  const wraps = [...(view.querySelectorAll?.('.spotwrap') || [])], had = wraps.map(w => spotZoomInit(w));
  restored = had.some(Boolean);
  spotFullSet(spotFull, true);
  // a map you haven't zoomed yet opens at Fit (the whole map in view), whatever the last map was zoomed to or whether
  // it was full screen: going through an exit never carries the zoom over
  wraps.forEach((w, i) => { const z = spotInitialZoom(had[i], spotFitZoom(w)); if (z != null) { spotZoomApply(w, z); spotSave(w); } });
  const wrap = view.querySelector?.('.spotwrap'), svg = wrap?.querySelector('svg');
  if (wrap && svg && t0 && !restored) {
    const V = spotView0(m0), k = svg.clientWidth / ((V[2] - V[0]) * 8);
    wrap.scrollLeft = ((t0.x - V[0]) * 8 + 4) * k - wrap.clientWidth / 2;
    wrap.scrollTop = ((t0.y - V[1]) * 8 + 4) * k - wrap.clientHeight / 2;
  }
}
// Tap a trainer on the map: their full card (team, levels, moves, battle picks, defeated box) slides up over the map,
// the same card as on the place page. The map stays where it was underneath; Close, a tap outside or Back shuts it.
let spotSheet = null, spotCur = null;
// Tap grass, water, cave floor or a rock on the map: the wild Pokémon there, with caught boxes, as on the place page
function spotWildHtml(locId, id) {
  const [, mapName, kind] = id.split(':'), loc = state.locations[locId], m = spotCur?.locId === locId && spotCur.maps.find(x => x.map === mapName);
  if (!loc || !m) return '';
  const list = spotWild(loc, m, kind), s = cur(), here = typeof stageOf === 'function' ? stageOf(locId) : 0;
  const head = `${kind === '1' ? (m.tiles.includes('g') ? 'Tall grass' : 'Cave floor') : SPOT_WILD_NAME[kind]}${m.where !== 'Outside' ? ' · ' + m.where : ''}`;
  const row = (e, later) => spotMonRow(locId, e, later);
  const isLater = e => typeof encStage === 'function' && encStage(locId, e) > here;
  const now = list.filter(e => !isLater(e)), later = list.filter(isLater);
  const rows = now.map(e => row(e, false)).join('') + (later.length ? `<details class="later" data-sect><summary><h2>Come back later (${later.length})</h2></summary>
    <p class="note">${esc([...new Set(later.map(e => spotEncNeed(e)))].filter(Boolean).join('; '))}</p>${later.map(e => row(e, true)).join('')}</details>` : '');
  const body = rows ? `<div class="card">${now.length ? '' : '<p class="note">Nothing to catch here on your first visit.</p>'}${rows}</div>` : `<p class="note">No wild Pokémon on these tiles here.</p>`;
  return `<div class="spotsheetbg" data-sheetclose></div><div class="spotsheet" role="dialog" aria-modal="true" aria-label="${esc(head)}">
    <div class="sheetbar"><b>${esc(head)}</b><button class="btn sheetclose" data-sheetclose>Close</button></div>
    <div class="sheetbody">${body}<p class="note">Tick a Pokémon once you've caught one. <a href="#/loc/${locId}">See ${esc(loc.name)}</a></p></div></div>`;
}
function spotSheetHtml(locId, id) {
  if (id.startsWith('wild:')) return spotWildHtml(locId, id);
  const loc = state.locations[locId], t = loc && (loc.trainers || []).find(x => 'trainer:' + x.id === id);
  if (!t) return '';
  const card = trainerCard(t, battleStage(t, locId), { loc: locId })
    .replace(/<a class="tag catchlink spotlink"[^>]*>Show on map<\/a>/, '')
    .replace(/^(\s*<details\b[^>]*?)(\s+open)?>/, '$1 open>');  // always open here, even once beaten
  const head = t.class === t.name ? t.name : `${t.class} ${t.name}`;
  return `<div class="spotsheetbg" data-sheetclose></div><div class="spotsheet" role="dialog" aria-modal="true" aria-label="${esc(head)}">
    <div class="sheetbar"><b>${esc(head)}</b><button class="btn sheetclose" data-sheetclose>Close</button></div>
    <div class="sheetbody">${card}<p class="note"><a href="#/loc/${locId}">See ${esc(loc.name)}</a> · <a href="${spotHref(locId, id)}">Centre the map on them</a></p></div></div>`;
}
function spotSheetOpen(locId, id, again) {
  const html = spotSheetHtml(locId, id);
  if (!html) return false;
  const old = view.querySelector?.('.spotsheetwrap'), top = old?.querySelector('.sheetbody')?.scrollTop || spotSheet?.top || 0;
  old?.remove();
  const w = document.createElement('div');
  w.className = 'spotsheetwrap';
  w.innerHTML = html;
  view.appendChild?.(w);
  if (!again && spotSheet?.hash !== location.hash && history.pushState) history.pushState({ spotSheet: id }, '');  // Back closes it
  spotSheet = { hash: location.hash, id, loc: locId, top };
  const body = w.querySelector?.('.sheetbody');
  if (body) body.scrollTop = again ? top : 0;
  document.documentElement.classList.toggle('sheet-open', true);
  if (!again) w.querySelector?.('.sheetclose')?.focus({ preventScroll: true });
  return true;
}
function spotSheetClose(fromBack) {
  view.querySelector?.('.spotsheetwrap')?.remove();
  document.documentElement.classList.toggle('sheet-open', false);
  const was = spotSheet;
  spotSheet = null;
  if (!fromBack && was && history.state?.spotSheet) history.back();
}
view.addEventListener('click', e => {
  if (!location.hash.startsWith('#/spot/')) return;
  if (e.target.closest?.('[data-sheetclose]')) { e.preventDefault(); return spotSheetClose(); }
  // a link inside the card (a Pokémon, the place page, centring the map) leaves the card in place of it in the history,
  // so Back from there comes straight back to the map
  const go = e.target.closest?.('.spotsheet a[href^="#"]');
  if (go) {
    const pushed = history.state?.spotSheet;
    spotSheet = null; document.documentElement.classList.toggle('sheet-open', false);
    if (pushed && location.replace) { e.preventDefault(); location.replace(go.getAttribute('href')); }
    return;
  }
  // a layer chip: turn that kind of marker on or off and redraw, keeping your place
  const chip = e.target.closest?.('[data-layer]');
  if (chip) {
    const k = chip.dataset.layer, sx = window.scrollX || 0, sy = window.scrollY || 0;
    const wraps = [...(view.querySelectorAll?.('.spotwrap') || [])].map(w => [w.scrollLeft, w.scrollTop]);
    spotLayerSet(k, !spotLayers()[k]);
    const [, lid, tg] = /^#\/spot\/([^/]+)\/?(.*)$/.exec(location.hash) || [];
    Promise.resolve(renderSpot(lid, tg ? decodeURIComponent(tg) : 'all')).then(() => {
      [...(view.querySelectorAll?.('.spotwrap') || [])].forEach((w, i) => { if (wraps[i]) [w.scrollLeft, w.scrollTop] = wraps[i]; });
      window.scrollTo?.(sx, sy);
    });
    return;
  }
  // a trainer's marker or letter on the map, or their row in the key under it
  const a = e.target.closest?.('[data-sheet], a[href]'), m = a && /^#\/spot\/([^/]+)\/(trainer(?::|%3A).+)$/.exec(a.getAttribute('href') || '');
  const wp = !m && e.target.closest?.('[data-wildpill]'), wlid = (/^#\/spot\/([^/]+)/.exec(location.hash) || [])[1], wsvg = wp && wp.closest('svg.spotmap');
  if (wp && wsvg && spotCur?.locId === wlid) { spotSheetOpen(wlid, `wild:${wsvg.dataset.map}:${wp.dataset.wildpill}`); return; }
  if (!m) {
    // a tile with wild Pokémon (grass, cave floor, water) or a rock to smash: what lives there
    const svg = !a && e.target.closest?.('svg.spotmap'), lid = (/^#\/spot\/([^/]+)/.exec(location.hash) || [])[1];
    const mp = svg && spotCur?.locId === lid && spotCur.maps.find(x => x.map === svg.dataset.map);
    if (!mp || !svg.getBoundingClientRect) return;
    const V = spotView0(mp), b = svg.getBoundingClientRect(), x = V[0] + Math.floor((e.clientX - b.left) / b.width * (V[2] - V[0])), y = V[1] + Math.floor((e.clientY - b.top) / b.height * (V[3] - V[1]));
    const kind = spotTileKind(mp, x, y);
    if (kind && spotWild(state.locations[lid], mp, kind).length) spotSheetOpen(lid, `wild:${mp.map}:${kind}`);
    return;
  }
  if (spotSheetOpen(decodeURIComponent(m[1]), decodeURIComponent(m[2]))) e.preventDefault();
});
window.addEventListener('popstate', () => { if (spotSheet && !history.state?.spotSheet) spotSheetClose(true); });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (spotSheet) spotSheetClose(); else if (spotFull) spotFullSet(null); });
window.addEventListener('hashchange', () => { if (spotSheet && spotSheet.hash !== location.hash) { spotSheet = null; document.documentElement.classList.toggle('sheet-open', false); } });
Object.assign(PAGES, { spot: renderSpot });
// ticking something off on a map page redraws it, so a found item disappears and a beaten trainer turns grey
view.addEventListener('change', e => {
  if (e.target.dataset?.key && location.hash.startsWith('#/spot/')) setTimeout(() => route(true), 0);
  const k = e.target.dataset?.spotopt;
  if (k && location.hash.startsWith('#/spot/')) {
    setPref('spot-' + k, !!e.target.checked);
    setTimeout(() => route(true), 0);
  }
});

// Zoom and full screen. On a phone: pinch to zoom in on the spot under your fingers, drag with one finger to move around.
// Buttons do the same (+, −, Fit = the whole map in view), and Full screen gives a long map the whole screen.
// Taps on trainers, items and way-out labels work as before at any zoom.
const SPOT_ZMAX = 6;
let spotFull = null;          // the map shown full screen (stays on as you tap a way out to the next map)
const spotView = {};          // zoom and scroll per page and map, so a redraw keeps your place
const spotViewKey = w => location.hash + '|' + (w.dataset?.map || '');
function spotTools(m) {
  return `<div class="spottools"><b class="spottitle">${esc(m.where)}</b><span class="spotzoom"><button class="btn" data-mapzoom="out" aria-label="Zoom out">−</button><button class="btn" data-mapzoom="in" aria-label="Zoom in">+</button><button class="btn" data-mapzoom="fit" aria-label="Fit the whole map">Fit</button></span><button class="btn spotfullbtn" data-mapfull aria-label="Full screen">⛶ Full screen</button></div>`;
}
// the part of the map drawn, in tiles [x0, y0, x1, y1]: all of it, or the one area of a split route
const spotView0 = m => m.view || [0, 0, m.w, m.h];
// the zoom that shows the whole map at once (never bigger than the normal size)
function spotFitZoom(w) {
  const svg = w.querySelector('svg'), vb = svg.viewBox.baseVal, minW = +svg.dataset.minw || 0;
  const full = w.closest('.spotcard')?.classList.contains('full');
  const cw = w.clientWidth, ch = full ? w.clientHeight : window.innerHeight * 0.75, base = Math.max(cw, minW);
  return Math.min(1, ch * vb.width / vb.height / base);
}
// the zoom a map box starts at: what you left it at (a redraw after ticking a box), else Fit
const spotInitialZoom = (hadView, fit) => hadView ? null : Number.isFinite(fit) && fit > 0 ? Math.min(1, fit) : 1;
function spotZoomApply(w, z) {
  const svg = w.querySelector('svg'), minW = +svg.dataset.minw || 0;
  w._z = z;
  svg.style.width = z * 100 + '%';
  svg.style.minWidth = minW * z + 'px';
  w.classList.toggle('zoomed', z !== 1);
}
// zoom to z keeping the point (px, py) in the box (from its top left) where it is
function spotZoomTo(w, z, px = w.clientWidth / 2, py = w.clientHeight / 2) {
  const svg = w.querySelector('svg');
  z = Math.min(SPOT_ZMAX, Math.max(Math.min(1, spotFitZoom(w)), z));
  const fx = (w.scrollLeft + px) / svg.clientWidth, fy = (w.scrollTop + py) / svg.clientHeight;
  spotZoomApply(w, z);
  w.scrollLeft = fx * svg.clientWidth - px;
  w.scrollTop = fy * svg.clientHeight - py;
  spotSave(w);
}
const spotSave = w => { spotView[spotViewKey(w)] = { z: w._z || 1, sl: w.scrollLeft, st: w.scrollTop }; };
// set up one map box; true if it got back the zoom and scroll it had before a redraw
function spotZoomInit(w) {
  w._z = 1;
  const v = spotView[spotViewKey(w)];
  if (v && v.z !== 1) spotZoomApply(w, v.z);
  if (v) { w.scrollLeft = v.sl; w.scrollTop = v.st; }
  w.addEventListener('scroll', () => { if (!w._pinch) spotSave(w); }, { passive: true });
  // two fingers: pinch. The drawing is scaled with a transform while your fingers move (smooth even on big maps),
  // then redrawn at the new size when you let go.
  const svg = w.querySelector('svg');
  const mid = t => { const r = w.getBoundingClientRect(); return [(t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top]; };
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
  w.addEventListener('touchstart', e => {
    if (e.touches.length !== 2) return;
    const [mx, my] = mid(e.touches);
    w._pinch = { d0: dist(e.touches), z0: w._z || 1, cx: w.scrollLeft + mx, cy: w.scrollTop + my, W: svg.clientWidth, H: svg.clientHeight, s: 1, mx, my };
    svg.style.transformOrigin = '0 0';
  }, { passive: true });
  w.addEventListener('touchmove', e => {
    const p = w._pinch;
    if (!p || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();  // no page zoom or scroll while pinching the map (a pan the browser already started can't be cancelled)
    const lo = Math.min(1, spotFitZoom(w));
    p.s = Math.min(SPOT_ZMAX, Math.max(lo, p.z0 * dist(e.touches) / p.d0)) / p.z0;
    [p.mx, p.my] = mid(e.touches);
    // keep the spot that started under your fingers under them as they move
    svg.style.transform = `translate(${w.scrollLeft + p.mx - p.cx * p.s}px,${w.scrollTop + p.my - p.cy * p.s}px) scale(${p.s})`;
  }, { passive: false });
  const end = e => {
    const p = w._pinch;
    if (!p || e.touches.length >= 2) return;
    w._pinch = null;
    w._noTap = Date.now() + 400;  // lifting the fingers isn't a tap on a marker
    svg.style.transform = '';
    spotZoomApply(w, p.z0 * p.s);
    w.scrollLeft = p.cx / p.W * svg.clientWidth - p.mx;
    w.scrollTop = p.cy / p.H * svg.clientHeight - p.my;
    spotSave(w);
  };
  w.addEventListener('touchend', end);
  w.addEventListener('touchcancel', end);
  w.addEventListener('gesturestart', e => e.preventDefault());  // Safari's own page zoom
  w.addEventListener('click', e => { if (w._noTap > Date.now()) { e.preventDefault(); e.stopPropagation(); } }, true);
  // ctrl + mouse wheel, or a trackpad pinch on a computer
  w.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = w.getBoundingClientRect();
    spotZoomTo(w, (w._z || 1) * Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  return !!v;
}
// full screen: the map's card covers the page (and the browser goes full screen where it can)
function spotFullSet(map, redraw) {
  const was = spotFull;
  spotFull = map;
  let shown = false;
  for (const c of view.querySelectorAll?.('.spotcard') || []) {
    const on = !!map && c.dataset.map === map;
    shown ||= on;
    c.classList.toggle('full', on);
    const b = c.querySelector('[data-mapfull]');
    if (b) { b.textContent = on ? '✕ Close' : '⛶ Full screen'; b.setAttribute('aria-label', on ? 'Close full screen' : 'Full screen'); }
  }
  document.documentElement.classList.toggle('map-full', shown);
  const de = document.documentElement;
  if (shown && !redraw && !was && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen().catch(() => {});
  if (!map && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}
document.addEventListener('click', e => {
  const zb = e.target.closest?.('[data-mapzoom]'), fb = e.target.closest?.('[data-mapfull]');
  if (!zb && !fb) return;
  const card = (zb || fb).closest('.spotcard'), w = card?.querySelector('.spotwrap');
  if (!w) return;
  e.preventDefault();
  if (fb) {
    const map = card.classList.contains('full') ? null : card.dataset.map;
    spotFullSet(map);
    if (map) { card.scrollIntoView?.(); spotZoomTo(w, w._z || 1); }
    return;
  }
  const k = zb.dataset.mapzoom;
  spotZoomTo(w, k === 'fit' ? spotFitZoom(w) : k === 'in' ? (w._z || 1) * 1.5 : (w._z || 1) / 1.5);
});
// leaving full screen with the browser's own control (Esc, Back on Android) closes it here too
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && spotFull) spotFullSet(null); });
window.addEventListener('hashchange', () => { if (spotFull && !location.hash.startsWith('#/spot/')) spotFullSet(null); });
