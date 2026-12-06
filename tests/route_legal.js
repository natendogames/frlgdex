'use strict';
// Every route line and spur on every map is replayed one tile at a time and must be a legal walk: in bounds, no
// walls (except through a door), ledges only hopped the way they jump (down, or east/west/north where the map says so)
// and landing on open ground, and no step between two tiles of different height. Water, waterfalls, trees and rocks
// are passed only where the walk already has Surf, Waterfall, Cut or Rock Smash at that story point (otherwise the
// tile is hatched and not walked), which this test can't see. Separate from the code that draws the route
// (scripts/mapdraw.py and the walk in scripts/reach.py): it reads only the drawn map (data/itemmaps) and the tile
// heights (data/verify/route-elev.json).
// Run: node tests/route_legal.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'data');
const elevAll = JSON.parse(fs.readFileSync(path.join(dir, 'verify', 'route-elev.json'), 'utf8'));
const fails = [], fail = m => fails.push(m);
const LEDGE = { l: [0, 1], '»': [1, 0], '«': [-1, 0], '⌃': [0, -1] };
const unrle = s => s.split(',').flatMap(p => { const [v, n] = p.split('*'); return Array(+n).fill(+v); });
let maps = 0, steps = 0, hops = 0;
for (const f of fs.readdirSync(path.join(dir, 'itemmaps'))) {
  const lid = f.slice(0, -5), ms = JSON.parse(fs.readFileSync(path.join(dir, 'itemmaps', f), 'utf8')).maps;
  for (const m of ms) {
    if (!m.route) continue;
    maps++;
    const at = `${lid} ${m.map}`, el = elevAll[m.map] && unrle(elevAll[m.map]);
    if (!el || el.length !== m.w * m.h) { fail(`${at}: no tile heights`); continue; }
    const T = (x, y) => m.tiles[y * m.w + x], E = (x, y) => el[y * m.w + x];
    const door = new Set(m.doors.map(([x, y]) => x + ',' + y));
    // a path as unit steps; the points are corners, so each leg is straight
    const unit = pts => { const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { let [x, y] = out[out.length - 1]; const [tx, ty] = pts[i]; if (x !== tx && y !== ty) { fail(`${at}: a route leg isn't straight (${x},${y} to ${tx},${ty})`); return out; } while (x !== tx || y !== ty) { x += Math.sign(tx - x); y += Math.sign(ty - y); out.push([x, y]); } } return out; };
    for (const r of m.route) for (const pts of [r.main, ...r.spurs]) {
      const p = unit(pts);
      for (let i = 1; i < p.length; i++) {
        steps++;
        const [ax, ay] = p[i - 1], [bx, by] = p[i], dx = bx - ax, dy = by - ay, w = `${at} step ${ax},${ay} -> ${bx},${by}`;
        if (Math.abs(dx) + Math.abs(dy) !== 1) { fail(`${w}: not one step`); continue; }
        if (bx < 0 || by < 0 || bx >= m.w || by >= m.h) { fail(`${w}: off the map`); continue; }
        const tb = T(bx, by), ta = T(ax, ay);
        if (LEDGE[ta] && !(i >= 2 && p[i - 2][0] === ax - dx && p[i - 2][1] === ay - dy && LEDGE[ta][0] === dx && LEDGE[ta][1] === dy)) { fail(`${w}: leaves a ledge not by hopping it`); continue; }
        if (LEDGE[tb]) {
          hops++;
          if (LEDGE[tb][0] !== dx || LEDGE[tb][1] !== dy) { fail(`${w}: climbs a ledge (it jumps ${tb === 'l' ? 'down' : tb === '»' ? 'east' : tb === '«' ? 'west' : 'north'}, the route goes the other way)`); continue; }
          const lx = bx + dx, ly = by + dy;
          if (!(lx >= 0 && ly >= 0 && lx < m.w && ly < m.h) || T(lx, ly) === '#' || !p[i + 1] || p[i + 1][0] !== lx || p[i + 1][1] !== ly) fail(`${w}: a ledge hop that doesn't land on open ground`);
          continue;  // a hop ignores heights
        }
        if (tb === '#' && !door.has(bx + ',' + by)) fail(`${w}: walks into a wall`);
        const ea = E(ax, ay), eb = E(bx, by);
        if (!LEDGE[ta] && ea !== eb && ea !== 0 && ea !== 15 && eb !== 0 && eb !== 15 && ta !== 'w' && tb !== 'w') fail(`${w}: steps between heights ${ea} and ${eb}`);
      }
    }
  }
}
console.log(`${maps} maps, ${steps} steps replayed (${hops} ledge hops)`);
if (maps < 50) fail(`only ${maps} maps have a route`);
if (fails.length) { console.log(fails.slice(0, 40).join('\n')); console.log(`${fails.length} illegal steps`); process.exit(1); }
console.log('every route step is a legal move');
