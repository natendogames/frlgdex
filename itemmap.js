'use strict';
// "Show on map": a drawing of the map an item or trainer is on, with a marker on its exact tile. The maps are drawn at build time
// from the game's tile data (scripts/mapdraw.py writes data/itemmaps/<place>.json), not from its artwork. Shared by
// the FireRed/LeafGreen, Emerald and Seaglass apps. Page: #/spot/<place id>/<item id | trainer:<id> | gift:<id> | all>.
const SPOT_FILL = { '#': 'url(#sp-wall)', g: 'url(#sp-grass)', w: 'url(#sp-water)', f: 'url(#sp-fall)', s: 'url(#sp-sand)', i: 'var(--map-ice)', l: 'var(--map-ledge)' };
// our own simple tile drawings: grass tufts, water ripples, sand specks, a rough wall
const SPOT_DEFS = `<defs>
  <pattern id="sp-grass" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-grass)"/><path d="M1.5 6.5l1-3 1 3M4.5 7.5l1-3 1 3" fill="none" stroke="var(--map-grass-ink)" stroke-width=".9"/></pattern>
  <pattern id="sp-water" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-water)"/><path d="M0 3q2-1.5 4 0t4 0M0 7q2-1.5 4 0t4 0" fill="none" stroke="var(--map-water-ink)" stroke-width=".7"/></pattern>
  <pattern id="sp-fall" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-water)"/><path d="M2 0v8M6 0v8" stroke="var(--map-water-ink)" stroke-width="1"/></pattern>
  <pattern id="sp-sand" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-sand)"/><circle cx="2" cy="2" r=".6" fill="var(--map-sand-ink)"/><circle cx="6" cy="5" r=".6" fill="var(--map-sand-ink)"/></pattern>
  <pattern id="sp-wall" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--map-wall)"/><path d="M0 8L8 0" stroke="var(--map-wall-ink)" stroke-width=".6"/></pattern>
  <pattern id="sp-later" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--map-later-tint)"/><path d="M0 0v6" stroke="var(--map-later)" stroke-width="1.6"/></pattern>
  <marker id="sp-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="var(--map-route)"/></marker>
</defs>`;
// Map options (kept on this device): "First visit only" hides the parts you can't reach yet and what's in them;
// "Route line" draws the way through. Areas you can't reach yet are hatched and labelled with what they need.
const spotOpt = (k, dflt) => { try { const v = localStorage.getItem('spot-' + k); return v === null ? dflt : v === '1'; } catch (e) { return dflt; } };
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
  let r = '';
  for (const part of m.route || []) {
    for (const sp of part.spurs) r += `<polyline class="spotspur" points="${pts(sp)}" fill="none" stroke="var(--map-route)" stroke-width="1.4" stroke-dasharray="1.5 2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`;
    const [x0, y0] = part.main[0];
    if (part.main.length > 1) r += `<polyline class="spotroute" points="${pts(part.main)}" fill="none" stroke="var(--map-route)" stroke-width="2.4" stroke-dasharray="2.5 3" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#sp-arrow)"/>`;
    r += `<circle class="spotstart" cx="${x0 * T + 4}" cy="${y0 * T + 4}" r="3" fill="var(--map-route)"><title>Start here on your first visit</title></circle>`;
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
const spotExitHref = (e, from) => e.map ? spotHref(e.loc, 'map:' + e.map + (from ? '~' + from : '')) : e.loc ? `#/loc/${e.loc}` : '';
const spotExitName = e => (SPOT_ARROW[e.side] ? SPOT_ARROW[e.side] + ' ' : '') + e.to;
function spotExitLabel(e, W, H, from) {
  const T = 8, full = spotExitName(e), text = full.length > 20 ? full.slice(0, 19) + '…' : full, href = spotExitHref(e, from);
  const wd = 6 + text.length * 4.1, hh = 10;
  // just inside the edge it leads off, or just above the door
  let cx = e.x * T + 4, cy = e.side === 'down' ? H - hh / 2 - 1 : e.side === 'up' ? hh / 2 + 1 : e.y * T + 4 - (e.side === 'door' ? 9 : 0);
  if (e.side === 'left') cx = wd / 2 + 1; else if (e.side === 'right') cx = W - wd / 2 - 1;
  cx = Math.min(Math.max(cx, wd / 2 + 1), W - wd / 2 - 1); cy = Math.min(Math.max(cy, hh / 2 + 1), H - hh / 2 - 1);
  const g = `<title>${esc(full)}</title><rect x="${cx - wd / 2}" y="${cy - hh / 2}" width="${wd}" height="${hh}" rx="3" fill="var(--map-exit)" opacity=".92"/><text x="${cx}" y="${cy + 2.6}" text-anchor="middle" font-size="7.2" font-weight="700" fill="var(--map-exit-ink)">${esc(text)}</text>`;
  return href ? `<a href="${href}" class="spotexit">${g}</a>` : `<g class="spotexit">${g}</g>`;
}
// the same ways out as big buttons under the map, easier to tap on a phone
function spotExitList(m) {
  const ex = m.exits || [];
  if (!ex.length) return '';
  const seen = new Set();
  const chips = ex.filter(e => { const k = e.side + e.to; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(e => { const h = spotExitHref(e, m.map); return h ? `<a class="tag catchlink exitlink" href="${h}">${esc(spotExitName(e))}</a>` : `<span class="tag exitlink">${esc(spotExitName(e))}</span>`; });
  return `<div class="spotexits"><b>Ways in and out</b> <span class="note">· tap one to open that map</span><div>${chips.join(' ')}</div></div>`;
}
function spotSvg(m, loc, target, checks, opts) {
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
      if (c === 'l') for (let k = x; k < e; k++) r += `<path d="M${k * T + 1} ${y * T + 2}l3 4l3-4" fill="none" stroke="var(--map-ink)" stroke-width="1"/>`;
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
  let badges = '';
  for (const tr of L.trainers) {
    if (hide(tr)) continue;
    const id = 'trainer:' + tr.id, t = trainers.find(x => x.id === tr.id);
    const done = t && checks[tk(locId, t)], cx = tr.x * T + 4, cy = tr.y * T + 4;
    r += `<a href="${spotHref(locId, id)}" data-sheet="${esc(id)}"><title>${esc(tr.name)}${done ? ' (beaten)' : ''}</title><rect x="${tr.x * T - 4}" y="${tr.y * T - 4}" width="16" height="16" fill="transparent"/>${spotPerson(cx, cy, done ? 'var(--map-done)' : 'var(--map-trainer)', true)}</a>`;
    badges += `<a href="${spotHref(locId, id)}" data-sheet="${esc(id)}">${spotBadge(cx, cy, W, tr.label, done ? 'var(--map-done)' : 'var(--map-trainer)', tr.later)}</a>`;
  }
  for (const it of L.items) {
    const cx = it.x * T + 4, cy = it.y * T + 4, done = checks[`${locId}:item:${it.id}`];
    if (done && it.id !== target || hide(it)) continue;  // found items disappear (unless it's the one you opened)
    const col = 'var(--map-item)';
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
    if (gs.every(x => checks[`${locId}:gift:${x.id}`]) && !gs.some(x => 'gift:' + x.id === target)) continue;
    r += `<a href="${spotHref(locId, id)}"><title>${esc(gs.map(x => x.name).join(', '))}${g.from ? ` (from ${esc(g.from)})` : ''}</title><rect x="${g.x * T - 4}" y="${g.y * T - 4}" width="16" height="16" fill="transparent"/>${spotPerson(cx, cy, 'var(--map-gift)', true)}${spotBall(cx + 4, cy + 3, 'var(--map-item)')}</a>`;
    if (g.label) badges += `<a href="${spotHref(locId, id)}">${spotBadge(cx, cy, W, g.label, 'var(--map-ink)', g.later)}</a>`;
  }
  badges = Z.over + badges;
  for (const e of m.exits || []) badges += spotExitLabel(e, W, H, m.map);
  // came here through a door or edge: circle the way back
  const back = target?.startsWith('map:') && target.split('~')[1];
  const t = spotFind(m, target) || (back && (m.exits || []).find(e => e.map === back));
  if (t) {
    const cx = t.x * T + 4, cy = t.y * T + 4;
    r += `<circle cx="${cx}" cy="${cy}" r="13" fill="none" stroke="var(--map-target)" stroke-width="3" class="spotpulse"/>
      <line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="var(--map-target)" stroke-width=".6" stroke-dasharray="2 3"/>
      <line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke="var(--map-target)" stroke-width=".6" stroke-dasharray="2 3"/>`;
  }
  // at least 7px a tile on a phone, so a wide map scrolls sideways instead of shrinking
  const minW = Math.min(m.w * 7, 2000);
  return `${spotTools(m)}<div class="spotwrap" data-map="${esc(m.map)}"><svg class="spotmap" viewBox="0 0 ${W} ${H}" data-minw="${minW}" style="min-width:${minW}px" role="img" aria-label="Map of ${esc(m.where)}">
    ${SPOT_DEFS}<rect width="${W}" height="${H}" fill="var(--map-floor)"/>${r}${badges}</svg></div>${spotExitList(m)}${spotZoneList(m, o.first, o.route)}${spotKey(m, loc, target, checks, o)}`;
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
const spotFind = (m, target) => !target || target.startsWith('map:') ? null : target.startsWith('trainer:') ? (m.trainers || []).find(t => 'trainer:' + t.id === target)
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
    <span><i style="background:var(--map-door)"></i>Door or exit</span><span><i style="background:var(--map-exit)"></i>Where a way out leads (tap it)</span><span><i style="background:var(--map-sign)"></i>Sign</span><span><i style="background:var(--map-ledge)"></i>Ledge (jump down)</span>
    <span data-sp="mon"><i class="star"></i>One-off battle (legendary, hidden or disguised Pokémon)</span><span data-sp="berry"><i class="dot" style="background:var(--map-berry)"></i>Berry tree or soft soil</span>
    <span data-sp="d"><i style="background:var(--map-dive)"></i>Dive spot (deep water)</span><span data-sp="m"><i style="background:var(--map-mach)"></i>Mach Bike slope</span><span data-sp="r"><i style="background:var(--map-acro)"></i>Acro Bike rail or slope</span>
    <span><i class="hatch"></i>Come back later (the label says what it needs)</span><span><i class="route"></i>The way through on a first visit</span></div>`;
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
  const [mapT, cameFrom] = target?.startsWith('map:') ? target.slice(4).split('~') : [];
  const one = mapT ? d.maps.find(m => m.map === mapT) : null;
  if (target?.startsWith('map:') && !one) target = null;  // a map that isn't drawn any more: show them all
  const maps = one ? [one] : target ? d.maps.filter(m => spotFind(m, target)) : d.maps;
  const m0 = maps[0], t0 = one ? (one.exits || []).find(e => e.map === cameFrom) : m0 && spotFind(m0, target);
  let html = '', after = '';
  if (one) {
    html += `<div class="card"><div class="spothead"><b>${esc(one.where === 'Outside' ? loc.name : `${loc.name}: ${one.where}`)}</b></div><p class="note">Numbers are things to collect and letters are trainers. Labels at the edges and doors say where each way out leads: tap one to go there.</p></div>`;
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
    html += `<div class="card"><p class="note">${ni} item${ni === 1 ? '' : 's'} left to find, ${ng ? `${ng} gift${ng === 1 ? '' : 's'} to collect, ` : ''}and ${nt} trainer${nt === 1 ? '' : 's'} here. Numbers are things to collect and letters are trainers, in the order the ${esc(loc.name)} page lists them. Things you tick off disappear from the map. Tap any marker for details, or a label at a door or edge to go where it leads.</p></div>`;
  }
  const opts = spotOpts();
  if (maps.some(m => m.zones || m.route)) html += spotOptsHtml(opts);
  for (const m of maps) html += `${maps.length > 1 || !target ? `<h2 id="map-${esc(m.map)}">${esc(m.where)}</h2>` : ''}<div class="card spotcard" data-map="${esc(m.map)}">${spotSvg(m, loc, target, s.checks, opts)}</div>`;
  const has = new Set(d.maps.flatMap(m => [...(m.special || []).map(x => x.k), ...(m.ground || []).map(z => z[3])]));  // only what these maps show
  html += after + SPOT_LEGEND.replace(/<span data-sp="(\w+)">.*?<\/span>/g, (all, k) => has.has(k) ? all : '') + `<p class="note">Drawn from the game's map data. ${target ? `<a href="#/spot/${locId}/all">Whole map of ${esc(loc.name)}</a> · ` : ''}<a href="#/loc/${locId}">Back to ${esc(loc.name)}</a></p>`;
  view.innerHTML = html;
  // a big map scrolls inside its box: centre the selected marker there, and keep the page itself at the top
  // a trainer card you had open over the map stays open when the page redraws (after ticking a box)
  if (spotSheet && spotSheet.hash === location.hash) spotSheetOpen(locId, spotSheet.id, true);
  else spotSheet = null;
  // zoom and full screen: the same zoom, scroll and full screen come back when the page redraws (after ticking a box)
  if (spotFull && !maps.some(m => m.map === spotFull)) spotFull = maps.length === 1 ? maps[0].map : null;
  let restored = false;
  for (const w of view.querySelectorAll?.('.spotwrap') || []) restored = spotZoomInit(w) || restored;
  spotFullSet(spotFull, true);
  const wrap = view.querySelector?.('.spotwrap'), svg = wrap?.querySelector('svg');
  if (wrap && svg && t0 && !restored) {
    const k = svg.clientWidth / (m0.w * 8);
    wrap.scrollLeft = (t0.x * 8 + 4) * k - wrap.clientWidth / 2;
    wrap.scrollTop = (t0.y * 8 + 4) * k - wrap.clientHeight / 2;
  }
}
// Tap a trainer on the map: their full card (team, levels, moves, battle picks, defeated box) slides up over the map,
// the same card as on the place page. The map stays where it was underneath; Close, a tap outside or Back shuts it.
let spotSheet = null;
function spotSheetHtml(locId, id) {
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
  // a trainer's marker or letter on the map, or their row in the key under it
  const a = e.target.closest?.('[data-sheet], a[href]'), m = a && /^#\/spot\/([^/]+)\/(trainer(?::|%3A).+)$/.exec(a.getAttribute('href') || '');
  if (!m) return;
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
    try { localStorage.setItem('spot-' + k, e.target.checked ? '1' : '0'); } catch (err) { /* private mode: just this time */ }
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
// the zoom that shows the whole map at once (never bigger than the normal size)
function spotFitZoom(w) {
  const svg = w.querySelector('svg'), vb = svg.viewBox.baseVal, minW = +svg.dataset.minw || 0;
  const full = w.closest('.spotcard')?.classList.contains('full');
  const cw = w.clientWidth, ch = full ? w.clientHeight : window.innerHeight * 0.75, base = Math.max(cw, minW);
  return Math.min(1, ch * vb.width / vb.height / base);
}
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
