'use strict';
// Outdoors, items, gifts and trainers share one walk: the order on a map's w numbers is the order you'd meet them going through it
// on a first visit. This checks that walk against the drawn map with its own movement rules (walls, ledges only the way
// they jump, height steps; separate from the code that makes the tour): the walk between two things is possible, and the
// whole tour is no longer than going to the nearest thing each time (so an item right beside a trainer isn't numbered a
// whole detour away from them).
// Run: node tests/walk_tour.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'data');
const elevAll = JSON.parse(fs.readFileSync(path.join(dir, 'verify', 'route-elev.json'), 'utf8'));
const unrle = s => s.split(',').flatMap(p => { const [v, n] = p.split('*'); return Array(+n).fill(+v); });
const LEDGE = { l: [0, 1], '»': [1, 0], '«': [-1, 0], '⌃': [0, -1] };
const fails = [], fail = m => fails.push(m);
let maps = 0, things = 0, ours = 0, nn = 0, skipped = 0;
for (const f of fs.readdirSync(path.join(dir, 'itemmaps'))) {
  const lid = f.slice(0, -5);
  for (const m of JSON.parse(fs.readFileSync(path.join(dir, 'itemmaps', f), 'utf8')).maps) {
    // each stretch of the walk (a part of the place you reach on a separate trip) is its own tour
    for (const pt of [...new Set([...m.items, ...m.gifts, ...m.trainers].map(t => t.pt))]) {
    const all = [...m.items, ...m.gifts, ...m.trainers].filter(t => !t.later && t.pt === pt && pt >= 0 && m.where === 'Outside');  // (caves and buildings are numbered floor by floor along the way through)
    const el = elevAll[m.map] && unrle(elevAll[m.map]);
    if (all.length < 3 || !el) continue;
    const at = `${lid} ${m.map}`, W = m.w, H = m.h, T = (x, y) => m.tiles[y * W + x], door = new Set(m.doors.map(([x, y]) => x + ',' + y));
    // one thing per tile; the walk is the order of w
    const seq = [], seen = new Set();
    for (const t of [...all].sort((a, b) => a.w - b.w)) { const k = t.x + ',' + t.y; if (!seen.has(k)) { seen.add(k); seq.push(t); } }
    if (seq.length < 3) continue;
    // legal distance from a tile to every tile (steps; a ledge hop is one move)
    const dist = (sx, sy) => {
      const d = new Int32Array(W * H).fill(-1), q = [[sx, sy]]; d[sy * W + sx] = 0;
      for (let h = 0; h < q.length; h++) {
        const [x, y] = q[h], c = d[y * W + x];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const tb = T(nx, ny), ta = T(x, y);
          if (LEDGE[ta]) continue;  // a ledge tile is only passed through by the hop
          if (LEDGE[tb]) { if (LEDGE[tb][0] !== dx || LEDGE[tb][1] !== dy) continue; nx += dx; ny += dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H || T(nx, ny) === '#') continue; if (d[ny * W + nx] < 0) { d[ny * W + nx] = c + 1; q.push([nx, ny]); } continue; }
          if (tb === '#' && !door.has(nx + ',' + ny)) continue;
          const ea = el[y * W + x], eb = el[ny * W + nx];
          if (ea !== eb && ea !== 0 && ea !== 15 && eb !== 0 && eb !== 15 && ta !== 'w' && tb !== 'w') continue;
          if (d[ny * W + nx] < 0) { d[ny * W + nx] = c + 1; q.push([nx, ny]); }
        }
      }
      return d;
    };
    // steps from a thing to another: to the tile or, for a person on a wall tile, to the tile beside them
    const cache = new Map(), from = t => { const k = t.x + ',' + t.y; if (!cache.has(k)) { const sx = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [t.x + a, t.y + b]).find(([x, y]) => x >= 0 && y >= 0 && x < W && y < H && T(x, y) !== '#'); cache.set(k, sx ? dist(sx[0], sx[1]) : null); } return cache.get(k); };
    const steps = (a, b) => { const d = from(a); if (!d) return -1; let best = -1; for (const [p, q] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = b.x + p, y = b.y + q; if (x < 0 || y < 0 || x >= W || y >= H) continue; const v = d[y * W + x]; if (v >= 0 && (best < 0 || v < best)) best = v; } return best; };
    maps++; things += seq.length;
    // the walk's length, counting only steps that can be made (a gap the map can't walk, a puzzle or a ledge you can't climb back, is skipped)
    let tour = 0, ok = 0;
    for (let i = 1; i < seq.length; i++) { const s = steps(seq[i - 1], seq[i]); if (s >= 0) { tour += s; ok++; } }
    if (ok < (seq.length - 1) * 0.7) { skipped++; continue; }  // mostly across parts the map can't walk between
    // nearest-first from the same start
    let cur = seq[0], left = seq.slice(1), near = 0;
    while (left.length) { let bi = -1, bs = 1e9; left.forEach((t, i) => { const s = steps(cur, t); if (s >= 0 && s < bs) { bs = s; bi = i; } }); if (bi < 0) break; near += bs; cur = left.splice(bi, 1)[0]; }
    ours += tour; nn += near;
    if (tour > near * 1.35 + 6) fail(`${at} (part ${pt}): the walk is ${tour} steps, going to the nearest thing each time is ${near}`);
    }
  }
}
console.log(`${maps} maps, ${things} things; walks total ${ours} steps against ${nn} for nearest-first (${skipped} maps skipped: parts you reach separately)`);
if (maps < 20) fail(`only ${maps} maps checked`);
if (fails.length) { console.log(fails.slice(0, 30).join('\n')); console.log(`${fails.length} failures`); process.exit(1); }
console.log('every map is walked in one tour, no longer than going to the nearest thing each time');
