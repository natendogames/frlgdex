'use strict';
// Game progress: what the player has done (badges, HMs and key items, story events) worked out from the checkboxes
// they have already ticked, and used to open up everything that was waiting under "come back later".
// The build marks each thing with the need that gates it (a field move, a badge, a story point); here a need is met
// when the player has ticked the HM/item and the badge for it. Things stay locked until then.
// Loaded after app.js. Shared by tests/progress.js.

// Field moves and key items: the gift that gives it, and the badge that lets you use it (a trainer's id).
const PROG_BADGES = [
  { id: 'leader-brock', loc: 'pewter-city', name: 'Boulder Badge' }, { id: 'leader-misty', loc: 'cerulean-city', name: 'Cascade Badge' },
  { id: 'leader-lt-surge', loc: 'vermilion-city', name: 'Thunder Badge' }, { id: 'leader-erika', loc: 'celadon-city', name: 'Rainbow Badge' },
  { id: 'leader-koga', loc: 'fuchsia-city', name: 'Soul Badge' }, { id: 'leader-sabrina', loc: 'saffron-city', name: 'Marsh Badge' },
  { id: 'leader-blaine', loc: 'cinnabar-island', name: 'Volcano Badge' }, { id: 'leader-giovanni', loc: 'viridian-city', name: 'Earth Badge' }];
const PROG_ABILITIES = {
  cut: { name: 'Cut', gift: ['ss-anne', 'item-captains-office-hm01', 'HM01 Cut (S.S. Anne captain)'], badge: 'leader-misty', re: /^Cut\b/i },
  surf: { name: 'Surf', gift: ['safari-zone', 'item-secret-house-hm03', 'HM03 Surf (Safari Zone Secret House)'], badge: 'leader-koga', re: /^Surf\b/i },
  strength: { name: 'Strength', gift: ['fuchsia-city', 'item-wardens-house-hm04', 'HM04 Strength (Safari Zone warden, Fuchsia City)'], badge: 'leader-erika', re: /^Strength\b/i },
  'rock-smash': { name: 'Rock Smash', gift: ['ember-spa', 'item-kindle-road-ember-spa-hm06', 'HM06 Rock Smash (Ember Spa, One Island)'], badge: 'leader-sabrina', re: /^Rock Smash\b/ },
  waterfall: { name: 'Waterfall', gift: ['icefall-cave', 'icefall-cave-1f-hm07', 'HM07 Waterfall (Icefall Cave)', 'item'], badge: 'leader-blaine', re: /^Waterfall\b/i },
  'old-rod': { name: 'Old Rod', gift: ['vermilion-city', 'item-house-1-old-rod', 'Old Rod (Vermilion City)'] },
  'good-rod': { name: 'Good Rod', gift: ['fuchsia-city', 'item-house-2-good-rod', 'Good Rod (Fuchsia City)'] },
  'super-rod': { name: 'Super Rod', gift: ['route-12', 'item-fishing-house-super-rod', 'Super Rod (Route 12)'] }
};
const progKey = (loc, kind, id) => `${loc}:${kind}:${id}`;
const progHas = a => !!cur().checks[progKey(a.gift[0], a.gift[3] || 'gift', a.gift[1])] || (a.alt && !!cur().checks[progKey(a.alt[0], 'gift', a.alt[1])]);
const progBadge = id => { const b = PROG_BADGES.find(x => x.id === id); return !!cur().checks[progKey(b.loc, 'trainer', b.id)]; };
// can you use it in the field: the HM or item and, for an HM, its badge
// Everything you have ticked says something about where you are: a thing ticked at a place means you have been past
// every earlier place, and a thing ticked that needed Surf (or Cut...) means you can use it. progInfer() works that out
// from every existing checkbox, so nobody has to tell the app anything separately.
function progInfer() {
  const s = cur(), implied = new Set(); let reached = -1;
  for (const loc of Object.values(state.locations)) {
    const at = stageOf(loc.id);
    for (const [kind, list] of [['item', loc.items], ['gift', loc.gifts], ['trainer', loc.trainers]]) for (const x of list || []) {
      if (!s.checks[progKey(loc.id, kind, x.id)]) continue;
      if (at > reached) reached = at;
      const need = x.later0 ? (x.need || x.reach || '') : '';
      for (const [k, a] of Object.entries(PROG_ABILITIES)) if (a.re && a.re.test(need)) implied.add(k);
    }
  }
  state.prog = { reached, implied };
  return state.prog;
}
const abilityOpen = k => { const a = PROG_ABILITIES[k]; return !!a && ((progHas(a) && (!a.badge || progBadge(a.badge))) || !!state.prog?.implied.has(k)); };
const keyBattles = () => state.trainers.filter(b => b.location);
const battleDone = b => !!cur().checks[progKey(b.location, 'trainer', b.id)];
// a story point is done when you say so (Game progress page), or you have beaten a key battle at or after it
function storyDone(locId) {
  if (!locId) return true;
  if (cur().checks['story:' + locId]) return true;
  const at = stageOf(locId);
  if ((state.prog?.reached ?? -1) > at) return true;  // you have ticked something at a later place
  return keyBattles().some(b => battleDone(b) && stageOf(b.location) >= at);
}
const progLocByName = name => state.index.find(l => l.name === name)?.id;
// Is a "come back later" need met? `after` is the place the build says it opens at. A need that names a field move
// or a badge goes by that; anything else (a story point) goes by the place.
function needMet(need, after) {
  need = need || '';
  for (const [k, a] of Object.entries(PROG_ABILITIES)) if (a.re && a.re.test(need)) return abilityOpen(k);
  if (/^Rock Smash, to break/.test(need)) return abilityOpen('rock-smash');
  let m = /^(?:the )?(\w+) Badge \(the Trick Master/.exec(need) || /^(?:Norman's )?(?:the )?(\w+) Badge/.exec(need);
  if (m) { const b = PROG_BADGES.find(x => x.name.startsWith(m[1])); if (b) return progBadge(b.id); }
  if (/^the other seven badges/.test(need)) return PROG_BADGES.filter(b => b.id !== 'leader-giovanni' && progBadge(b.id)).length >= 7;
  if (/^four badges/.test(need)) return PROG_BADGES.filter(b => progBadge(b.id)).length >= 4;
  if (/^After the Hall of Fame|^After you bring a fossil/.test(need) || /Hall of Fame/.test(need)) return storyDone('pokemon-league');
  m = /^Come in from ([^:]+)/.exec(need);
  if (m) { const id = progLocByName(m[1]); if (id) return storyDone(id); }
  if (after) return storyDone(after);
  return false;
}
const thingOpen = x => needMet(x.need || x.reach, x.after || (typeof x.stage === 'string' ? x.stage : undefined));
// An encounter row waiting on a rod, a field move or a story point
function encOpen(locId, e) {
  if (!e) return false;
  const k = ({ 'old-rod': 'old-rod', 'good-rod': 'good-rod', 'super-rod': 'super-rod', surf: 'surf', 'rock-smash': 'rock-smash' })[e.method];
  if (k && !abilityOpen(k)) return false;
  if (e.after && !storyDone(e.after)) return false;
  return !!(k || e.after);
}
// Copy each thing's "later" the build wrote into later0 once, then set later from what you have done.
function applyProgress() {
  let opened = 0;
  progInfer();
  for (const loc of Object.values(state.locations)) {
    for (const list of [loc.items, loc.gifts, loc.trainers]) for (const x of list || []) {
      if (x.later0 === undefined) x.later0 = !!x.later;
      const now = x.later0 && !thingOpen(x);
      if (x.later0 && !now) opened++;
      x.later = now || undefined;
      if (!now) delete x.later;
    }
  }
  if (typeof buildFound === 'function') buildFound();
  state.opened = opened;
}
// a short string that changes when anything that unlocks content changes (used to redraw after a tick)
const progSig = () => { progInfer(); return progSigOf(); };
const progSigOf = () => state.prog.reached + [...state.prog.implied].sort().join() + Object.keys(PROG_ABILITIES).map(k => +abilityOpen(k)).join('') + PROG_BADGES.map(b => +progBadge(b.id)).join('')
  + keyBattles().map(b => +battleDone(b)).join('') + state.index.map(l => +!!cur().checks['story:' + l.id]).join('');

// Story points with no battle or gift to tick: a checkbox on that place's page, so players mark them as they go
const STORY_EVENTS = {
  'berry-forest': "Rescued Lostelle in Berry Forest (Three Island)",
  'pattern-bush': 'Came through Pattern Bush',
  'water-path': 'Came through Water Path',
  'victory-road': 'Came through Victory Road'
};
function storyEventCard(loc) {
  const t = STORY_EVENTS[loc.id];
  if (!t) return '';
  const k = 'story:' + loc.id, on = !!cur().checks[k];
  return `<div class="card" data-toc="Story"><h2>Story</h2>${checkRow(k, on, esc(t), on ? 'Done: things waiting on this are open' : 'Tick this when it is done to open what was waiting on it')}</div>`;
}
// ---------- the Game progress page ----------
function lockedCounts() {
  const out = { items: 0, gifts: 0, trainers: 0, mons: 0 };
  for (const loc of Object.values(state.locations)) {
    out.items += (loc.items || []).filter(x => x.later).length; out.gifts += (loc.gifts || []).filter(x => x.later).length;
    out.trainers += (loc.trainers || []).filter(x => x.later).length;
  }
  for (const l of state.index) for (const e of state.locations[l.id].encounters) if (encStage(l.id, e) > stageOf(l.id)) out.mons++;
  return out;
}
function renderGame() {
  setHeader('Game progress', true, 'routes');
  const s = cur(), ck = (k, t, sub) => checkRow(k, !!s.checks[k], t, sub);
  const badges = PROG_BADGES.filter(b => progBadge(b.id)).length;
  const bs = keyBattles(), bdone = bs.filter(battleDone).length;
  const next = bs.find(b => !battleDone(b));
  const lc = lockedCounts();
  let html = `<div class="card"><h2>Where you are</h2>${bar(bdone, bs.length)}
    <p><b>${badges}/8 badges</b> · ${bdone}/${bs.length} key battles${next ? ` · next: ${esc(next.name)} (${esc(next.where)})` : ' · the story is complete'}</p>
    <p class="note">The app works out what you can reach from what you tick off. Beat a Gym Leader and collect the HM or key item, and everything that needed it moves out of the "come back later" sections on the route pages and the maps.</p>
    <p class="note">Still waiting on you: ${lc.items} items, ${lc.gifts} gifts, ${lc.trainers} trainers, ${lc.mons} Pokémon encounters.${state.opened ? ` Already open because of your progress: ${state.opened}.` : ''}</p></div>`;
  html += `<div class="card"><h2>Badges</h2>${PROG_BADGES.map(b => ck(progKey(b.loc, 'trainer', b.id), b.name, `Beat ${esc(state.trainers.find(t => t.id === b.id)?.name || b.id)} (${esc(state.locations[b.loc].name)})`)).join('')}</div>`;
  html += `<div class="card"><h2>HMs and key items</h2>${Object.entries(PROG_ABILITIES).map(([k, a]) => {
    const open = abilityOpen(k), have = progHas(a), why = open ? 'Ready to use' : !have ? 'Get it first' : `Needs the ${PROG_BADGES.find(b => b.id === a.badge).name}`;
    return checkRow(progKey(a.gift[0], a.gift[3] || 'gift', a.gift[1]), have, esc(a.gift[2]), `${open ? '✓ ' : ''}${esc(why)}`);
  }).join('')}</div>`;
  html += `<div class="card"><h2>Story</h2><p class="note">Key battles you beat count automatically. Tick the rest as you go (the app counts any story point before a battle you beat as done).</p>${bs.map(b => ck(progKey(b.location, 'trainer', b.id), esc(b.name), esc(b.where))).join('')}</div>`;
  const events = state.index.filter(l => STORY_EVENTS[l.id]);
  if (events.length) html += `<div class="card"><h2>Story events</h2><p class="note">Places where something has to happen before other things open. Beating a later key battle ticks these for you.</p>${events.map(l => checkRow('story:' + l.id, !!s.checks['story:' + l.id], esc(STORY_EVENTS[l.id]), esc(l.name))).join('')}</div>`;
  view.innerHTML = html;
}
Object.assign(PAGES, { game: renderGame });
