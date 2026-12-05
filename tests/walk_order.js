'use strict';
// Walk order: every place lists its trainers and items in the order you meet them on a first trip through it (the
// map labels A, B, C and 1, 2, 3 follow scripts/mapdraw.py place_walk), and things you can only get later come after
// all of those, in the order you come back for them. tests/walk_order_cases.json holds hand-checked orders (from
// walking the decomp / ROM maps) that must hold.
// Run: node tests/walk_order.js
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..', 'data');
const fails = [], fail = m => fails.push(m);
const num = l => /^\d+$/.test(l) ? +l : l.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const index = JSON.parse(fs.readFileSync(path.join(D, 'locations.json'), 'utf8')).locations;
const stageOf = Object.fromEntries(index.map((l, i) => [l.id, i]));
const stage = x => typeof x.stage === 'number' ? x.stage : x.stage in stageOf ? stageOf[x.stage] : 0;
let places = 0, things = 0;
for (const l of index) {
  const loc = JSON.parse(fs.readFileSync(path.join(D, l.file), 'utf8'));
  const f = path.join(D, 'itemmaps', l.id + '.json');
  if (!fs.existsSync(f)) continue;
  places++;
  const maps = JSON.parse(fs.readFileSync(f, 'utf8')).maps;
  for (const [kind, groups] of [['trainers', ['trainers']], ['items', ['items', 'gifts']]]) {
    // one numbering across all the maps of the place
    const all = maps.flatMap(m => groups.flatMap(g => (m[g] || []).map(t => ({ ...t, map: m.map }))));
    const seen = new Map();
    for (const t of all) {
      if (!t.lbl) { fail(`${l.id}: ${t.name} on ${t.map} has no label`); continue; }
      const k = num(t.lbl);
      if (seen.has(k) && seen.get(k) !== t.o) fail(`${l.id}: label ${t.lbl} used twice in ${kind}`);
      seen.set(k, t.o);
    }
    const ks = [...seen.keys()].sort((a, b) => a - b);
    ks.forEach((k, i) => { if (k !== i + 1) fail(`${l.id}: ${kind} labels skip from ${ks[i - 1] ?? 0} to ${k}`); });
    // first-visit things before every come-back-later one, across the whole place
    const byO = [...all].sort((a, b) => a.o - b.o);
    // (a person who gives you something now and more later keeps one number for all of it)
    const nowLbl = new Set(all.filter(t => !t.later).map(t => t.lbl));
    const firstLater = byO.findIndex(t => t.later && !nowLbl.has(t.lbl));
    if (firstLater >= 0 && byO.slice(firstLater).some(t => !t.later)) fail(`${l.id}: a first-visit ${kind.slice(0, -1)} is numbered after a come-back-later one`);
    things += all.length;
  }
  // come-back-later things in the order you can come back for them
  const src = [...loc.items, ...(loc.gifts || [])].filter(x => x.later && x.lbl);
  const ord = [...src].sort((a, b) => num(a.lbl) - num(b.lbl));
  for (let i = 1; i < ord.length; i++) if (stage(ord[i]) < stage(ord[i - 1])) fail(`${l.id}: ${ord[i].name} (${ord[i].lbl}, you can come back for it earlier) is numbered after ${ord[i - 1].name} (${ord[i - 1].lbl})`);
  const tl = (loc.trainers || []).filter(t => t.later && t.lbl).sort((a, b) => num(a.lbl) - num(b.lbl));
  for (let i = 1; i < tl.length; i++) if (stage(tl[i]) < stage(tl[i - 1])) fail(`${l.id}: trainer ${tl[i].name} (${tl[i].lbl}) comes back earlier than ${tl[i - 1].name} (${tl[i - 1].lbl}) but is lettered after`);
}
// a gym leader comes after every trainer in their gym, and a trainer drawn on two tiles (Gina & Mia) has one letter
for (const l of index) {
  const loc = JSON.parse(fs.readFileSync(path.join(D, l.file), 'utf8'));
  const ts = (loc.trainers || []).filter(t => t.lbl);
  for (const ld of ts.filter(t => t.class === 'Leader' && /^Gym/.test(t.area || ''))) {
    for (const t of ts) if (t !== ld && /^Gym/.test(t.area || '') && t.class !== 'Leader' && !!t.later === !!ld.later && num(t.lbl) > num(ld.lbl))
      fail(`${l.id}: Leader ${ld.name} (${ld.lbl}) is lettered before gym trainer ${t.name} (${t.lbl})`);
  }
  const f = path.join(D, 'itemmaps', l.id + '.json');
  if (!fs.existsSync(f)) continue;
  const lbls = {};
  for (const m of JSON.parse(fs.readFileSync(f, 'utf8')).maps) for (const t of m.trainers || []) (lbls[t.id] ||= new Set()).add(t.lbl);
  for (const [id, set] of Object.entries(lbls)) if (set.size > 1) fail(`${l.id}: trainer ${id} has ${set.size} letters (${[...set].join(', ')})`);
}
// hand-checked orders
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'walk_order_cases.json'), 'utf8'));
let checked = 0;
for (const c of cases) {
  const loc = JSON.parse(fs.readFileSync(path.join(D, index.find(l => l.id === c.loc).file), 'utf8'));
  const list = c.kind === 'trainers' ? loc.trainers : [...loc.items, ...(loc.gifts || [])];
  if (c.order) {
    const got = c.order.map(id => list.find(x => x.id === id));
    got.forEach((x, i) => { if (!x || !x.lbl) fail(`${c.loc}: case "${c.why}": ${c.order[i]} not found or not on the map`); });
    for (let i = 1; i < got.length; i++) if (got[i] && got[i - 1] && num(got[i].lbl) <= num(got[i - 1].lbl))
      fail(`${c.loc}: ${c.why}: ${got[i - 1].name} (${got[i - 1].lbl}) should come before ${got[i].name} (${got[i].lbl})`);
  }
  if (c.areas) {  // floors in this order: every trainer on one floor before the next floor's
    const ts = list.filter(t => t.lbl && !t.later).sort((a, b) => num(a.lbl) - num(b.lbl));
    for (let i = 1; i < ts.length; i++) if (c.areas.indexOf(ts[i].area) < c.areas.indexOf(ts[i - 1].area))
      fail(`${c.loc}: ${c.why}: ${ts[i].name} (${ts[i].area}) is lettered after ${ts[i - 1].name} (${ts[i - 1].area})`);
  }
  checked++;
}
console.log(`walk order: ${places} places, ${things} labelled things, ${checked} hand-checked cases`);
if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
console.log('walk order OK');
