// Does each blue route line make sense to a first-time player? Replays every map's route parts from the drawn data:
//  1. a later part never re-walks an earlier part: no more than 30% of its tiles are tiles an earlier part walked
//     (a second way in to the same ground comes after you have already been through it)
//  2. no two parts end on the same tile (they would be leaving by the same way)
//  3. a later part that starts at a way in from another place says where it comes in from (the label on the map)
//  4. outdoors, the line retraces no more than half its tiles (it is one walk, not a trunk with back-and-forth);
//     one explained exception below. Indoors (caves, gyms, towers) a branching map has to be walked in and out of
//     dead-end rooms, so retracing there is not limited; walk_tour.js checks it is no longer than nearest-first.
// Run: node tests/route_sense.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'data', 'itemmaps');
const EXCEPT = { 'route-16:Route16': 'two dead-end branches off the road (the Cut trees); you walk each one out and back' };
const tilesOf = pts => { const out = []; pts.forEach((p, i) => { if (!i) return out.push(p); const q = pts[i - 1], n = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); for (let k = 1; k <= n; k++) out.push([q[0] + Math.sign(p[0] - q[0]) * k, q[1] + Math.sign(p[1] - q[1]) * k]); }); return out; };
const fails = []; let parts = 0, maps = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const lid = f.slice(0, -5);
  for (const m of JSON.parse(fs.readFileSync(path.join(dir, f))).maps || []) {
    if (!m.route || !m.route.length) continue;
    maps++;
    const at = `${lid}:${m.map}`, seen = new Set(), ends = new Set();
    m.route.forEach((r, i) => {
      parts++;
      const t = tilesOf(r.main), keys = t.map(p => p + ''), set = new Set(keys);
      if (i && [...set].filter(k => seen.has(k)).length > 0.3 * set.size) fails.push(`${at}: part ${i + 1} re-walks ${Math.round(100 * [...set].filter(k => seen.has(k)).length / set.size)}% of an earlier part`);
      const ex = (m.exits || []).find(e => Math.abs(e.x - r.main[0][0]) + Math.abs(e.y - r.main[0][1]) <= 1);
      if (i && ex && ex.loc && ex.loc !== lid && r.from !== ex.to) fails.push(`${at}: part ${i + 1} starts at the way in from ${ex.to} but is not labelled with it`);
      if (r.from && (!i || !ex || ex.to !== r.from)) fails.push(`${at}: part ${i + 1} is labelled "from ${r.from}" but does not start there`);
      const end = keys[keys.length - 1];
      if (ends.has(end)) fails.push(`${at}: part ${i + 1} ends on the same tile as an earlier part (${end})`);
      ends.add(end);
      if (m.where === 'Outside' && t.length > 20 && !EXCEPT[at]) {
        const c = {}; keys.forEach(k => c[k] = (c[k] || 0) + 1);
        const rep = Object.values(c).filter(n => n > 1).length;
        if (rep > 0.5 * set.size) fails.push(`${at}: part ${i + 1} retraces ${Math.round(100 * rep / set.size)}% of its tiles`);
      }
      keys.forEach(k => seen.add(k));
      for (const s of r.spurs) tilesOf(s).forEach(p => seen.add(p + ''));
    });
  }
}
console.log(`${maps} maps, ${parts} route parts checked`);
if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
console.log('no route part re-walks another or leaves by the same tile; outdoor lines do not double back');
