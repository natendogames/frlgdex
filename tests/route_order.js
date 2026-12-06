// The blue route line is one walk: it passes the things on a map in the same order as their numbers and letters.
// Per map, each thing belongs to the first route part that passes within one tile of it; within a part, following the
// line from its start, every thing must be passed after the one numbered before it (walk order w).
// Maps with side trips (spurs) are skipped: their order is checked by walk_tour.js.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'data', 'itemmaps');
let parts = 0; const fails = [];
const expand = main => { const t = []; main.forEach((p, i) => { if (!i) return t.push(p); const q = main[i - 1], n = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); for (let k = 1; k <= n; k++) t.push([q[0] + Math.sign(p[0] - q[0]) * k, q[1] + Math.sign(p[1] - q[1]) * k]); }); return t; };
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  for (const m of JSON.parse(fs.readFileSync(path.join(dir, f))).maps || []) {
    if (!m.route || !m.route.length || m.route.some(r => r.spurs.length)) continue;
    const lines = m.route.map(r => expand(r.main));
    const near = (t, p) => Math.abs(p[0] - t.x) + Math.abs(p[1] - t.y) <= 1;
    const stops = ['items', 'trainers', 'gifts'].flatMap(k => m[k] || []).filter(t => !t.later && t.w != null && (!m.zones || m.zones.t[t.y * m.w + t.x] === '.'));
    lines.forEach((tiles, li) => {
      const mine = stops.filter(t => lines.findIndex(l => l.some(p => near(t, p))) === li).sort((a, b) => a.w - b.w);
      parts++;
      let from = 0;
      for (const t of mine) { const i = tiles.findIndex((p, j) => j >= from && near(t, p)); if (i < 0) fails.push(`${f}: ${t.id} is passed before the thing numbered ahead of it`); else from = i; }
    });
  }
}
console.log(`${parts} route parts checked`);
if (fails.length) { console.log(fails.slice(0, 20).join('\n')); process.exit(1); }
console.log('the route line passes things in their walk order');
