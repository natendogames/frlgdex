'use strict';
// Puzzle solutions on the maps (scripts/puzzles.py): ice you slide on, spin tiles, thin ice and cracked floors.
// Every stored route is re-walked here with its own copy of the movement rules, read from the drawn tiles alone (not
// from the solver), and the map page must draw it. Run: node tests/puzzles.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
const DIR = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const ARROW = { '→': 'R', '←': 'L', '↑': 'U', '↓': 'D' };
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, renderSpot = app.get('renderSpot');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps');
  const kinds = {}, found = [];
  for (const f of fs.readdirSync(dir)) {
    const lid = f.slice(0, -5);
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const m of d.maps) {
      (m.puzzles || []).forEach((p, i) => {
        const tag = `${lid} ${m.map} #${i} (${p.kind})`;
        kinds[p.kind] = (kinds[p.kind] || 0) + 1; found.push([lid, m, i]);
        const T = (x, y) => (x < 0 || y < 0 || x >= m.w || y >= m.h) ? '#' : m.tiles[y * m.w + x];
        const door = (x, y) => (p.warps || []).some(([a, b]) => a === x && b === y);  // warps that fire as soon as you stand on them
        // what stands in the way (people who walk about don't count): objects, trainers, gift givers, item balls
        const person = (x, y, boulders) => (m.objects || []).some(o => o[0] === x && o[1] === y && o[2] !== 'wander' && !(boulders && o[2] === 'strength'))
          || m.items.some(i => !i.hidden && i.x === x && i.y === y) || (m.trainers || []).some(t => t.x === x && t.y === y) || (m.gifts || []).some(g => g.x === x && g.y === y && !g.w && !/^On the ground/.test(g.from || ''));
        const open = (x, y, b) => !'#wflo'.includes(T(x, y)) && !person(x, y, b) && T(x, y) !== 'x';
        if (!p.steps.length) fail(`${tag}: no written steps`);
        const P = p.path;
        if (P[0][0] !== p.from[0] || P[0][1] !== p.from[1]) fail(`${tag}: route doesn't start at the way in`);
        if (p.kind === 'warp') {
          // each jump: you stand on a warp tile and the next point is another warp tile; every other step is one open tile
          const J = new Set(p.jumps || []), isDoor = (q) => m.doors.some(([a, b]) => a === q[0] && b === q[1]);
          if (!J.size) fail(`${tag}: no jumps`);
          for (let k = 1; k < P.length; k++) {
            const a = P[k - 1], b = P[k];
            if (J.has(k - 1)) { if (!isDoor(a) || !isDoor(b)) fail(`${tag}: jump ${k} isn't between two warp tiles`); continue; }
            if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) fail(`${tag}: step ${k} isn't one tile`);
            if ('#wflo'.includes(T(b[0], b[1]))) fail(`${tag}: step ${k} is on ${T(b[0], b[1])}`);
            if (isDoor(b) && !J.has(k) && k < P.length - 1 && !(p.warps || []).every(([x, y]) => x !== b[0] || y !== b[1])) fail(`${tag}: step ${k} walks onto a warp pad at ${b} without using it`);
          }
          const e = P[P.length - 1];
          if (p.goal === 'exit' ? (e[0] !== p.to[0] || e[1] !== p.to[1]) : Math.abs(e[0] - p.to[0]) + Math.abs(e[1] - p.to[1]) !== 1) fail(`${tag}: doesn't finish at the goal`);
          if (!p.steps.length) fail(`${tag}: no written steps`);
          return;
        }
        if (p.kind === 'boulder') {
          // replay the pushes on the drawn tiles: you must be able to walk to the pushing square, the boulder is there,
          // and the square beyond is free
          let rocks = new Set((m.objects || []).filter(o => o[2] === 'strength').map(o => o.slice(0, 2).join(',')));
          const shut = new Set((p.shut || []).map(t => t.join(',')));  // barrier tiles a floor switch opens
          const el = (x, y) => parseInt(p.elev[y * m.w + x], 16);  // steps between different heights are blocked (0 and 15 go with anything)
          const level = (x, y, nx, ny) => { const a = el(x, y), b = el(nx, ny); return a === 0 || a === 15 || b === 0 || b === 15 || a === b; };
          const walk = (from) => {
            const seen = new Set([from.join(',')]), st = [from];
            while (st.length) {
              const [x, y] = st.pop();
              for (const [dx, dy] of Object.values(DIR)) {
                const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
                if (seen.has(k) || rocks.has(k) || shut.has(k) || !level(x, y, nx, ny) || !open(nx, ny, true) || door(nx, ny)) continue;
                seen.add(k); st.push([nx, ny]);
              }
            }
            return seen;
          };
          let at = p.from;
          if (!p.pushes.length) fail(`${tag}: no pushes`);
          {  // the goal must not be reachable with no pushes at all
            const r0 = walk(at), g0 = p.to.join(','), nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => (p.to[0] + a) + ',' + (p.to[1] + b));
            if (p.goal === 'exit' ? r0.has(g0) : nb.some(k => r0.has(k))) fail(`${tag}: ${p.to} can be reached without pushing anything`);
          }
          p.pushes.forEach((u, j) => {
            const reg = walk(at), bk = u.boulder.join(',');
            if (!rocks.has(bk)) { fail(`${tag}: push ${j + 1}: no boulder at ${bk}`); return; }
            if (!reg.has(u.by.join(','))) fail(`${tag}: push ${j + 1}: can't walk to ${u.by}`);
            const [dx, dy] = DIR[u.dir];
            if (u.by[0] + dx !== u.boulder[0] || u.by[1] + dy !== u.boulder[1] || u.boulder[0] + dx !== u.to[0] || u.boulder[1] + dy !== u.to[1]) fail(`${tag}: push ${j + 1}: not a one-square push in line`);
            const hole = T(u.to[0], u.to[1]) === 'o';
            if (!hole && (!open(u.to[0], u.to[1], true) || rocks.has(u.to.join(',')) || door(u.to[0], u.to[1]))) fail(`${tag}: push ${j + 1}: the boulder can't move to ${u.to}`);
            rocks.delete(bk); if (!hole) rocks.add(u.to.join(','));
            for (const t of u.opens || []) shut.delete(t.join(','));  // a boulder on the floor switch opens its barrier
            at = u.boulder;  // you step into the boulder's square
          });
          const reg = walk(at), gp = p.to.join(',');
          const stand = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => (p.to[0] + a) + ',' + (p.to[1] + b));
          if (!(p.goal === 'exit' ? reg.has(gp) || door(p.to[0], p.to[1]) && stand.some(k => reg.has(k)) : stand.some(k => reg.has(k)))) fail(`${tag}: after the pushes ${p.to} still can't be reached`);
          if (!p.steps.length) fail(`${tag}: no written steps`);
          return;
        }
        if (p.kind === 'ice' || p.kind === 'spin') {
          // slide from each stop pressing the leg's direction, with the rules rebuilt from the tiles
          const S = p.stops, D = p.dirs;
          if (!S || !D || S.length !== D.length + 1 || S[0] !== 0 || S[S.length - 1] !== P.length - 1) { fail(`${tag}: stops/dirs don't match the route`); return; }
          for (let k = 1; k < S.length; k++) {
            const a = P[S[k - 1]], b = P[S[k]];
            let d = D[k - 1], [x, y] = a, spun = false, n = 0;
            if (!DIR[d]) { fail(`${tag}: bad direction ${d}`); break; }
            const walked = [];
            for (;;) {
              const [ex, ey] = DIR[d], nx = x + ex, ny = y + ey;
              if (!open(nx, ny)) break;
              [x, y] = [nx, ny]; n++; walked.push([x, y]);
              if (door(x, y)) break;
              const t = T(x, y);
              if (t === 'i') continue;
              if (ARROW[t]) { d = ARROW[t]; spun = true; continue; }
              if (t === 'S') break;
              if (spun) continue;
              break;
            }
            if (x !== b[0] || y !== b[1]) { fail(`${tag}: leg ${k} from ${a} pressing ${D[k - 1]} ends at ${x},${y}, not ${b}`); break; }
            if (walked.length !== S[k] - S[k - 1] || walked.some((q, j) => q[0] !== P[S[k - 1] + 1 + j][0] || q[1] !== P[S[k - 1] + 1 + j][1])) { fail(`${tag}: leg ${k} tiles differ from the stored route`); break; }
          }
          if (!p.marks || !p.marks.length || p.marks[p.marks.length - 1] !== P.length - 1) fail(`${tag}: marks don't end the route`);
          P.forEach((q, k) => { if (k && k < P.length - 1 && door(q[0], q[1])) fail(`${tag}: crosses a door at ${q} mid-route`); });
          // the last stop is next to the item, or on the way out
          const e = P[P.length - 1];
          if (p.goal !== 'exit') { if (Math.abs(e[0] - p.to[0]) + Math.abs(e[1] - p.to[1]) !== 1) fail(`${tag}: doesn't finish next to the item`); }
          else if (e[0] !== p.to[0] || e[1] !== p.to[1]) fail(`${tag}: doesn't finish at the way out`);
          if (p.kind === 'ice' && !P.some(q => T(q[0], q[1]) === 'i')) fail(`${tag}: no ice on the route`);
          if (p.kind === 'spin' && !P.some(q => ARROW[T(q[0], q[1])])) fail(`${tag}: no spin tile on the route`);
        } else {
          const seen = new Set();
          let thinSteps = 0;
          P.forEach((q, k) => {
            const key = q.join(',');
            if (k && Math.abs(q[0] - P[k - 1][0]) + Math.abs(q[1] - P[k - 1][1]) !== 1) fail(`${tag}: step ${k} isn't one tile`);
            const t = T(q[0], q[1]);
            if ('#wflox'.includes(t) && k) fail(`${tag}: step ${k} is on ${t} at ${key}`);
            if (k && k < P.length - 1 && door(q[0], q[1])) fail(`${tag}: step ${k} crosses a door or ladder at ${key} that leaves the map`);
            if ((t === 'k' || t === 't') && seen.has(key)) fail(`${tag}: steps on ${key} twice`);
            if (t === 'k' || t === 't') seen.add(key);
            if (t === 't') thinSteps++;
          });
          if (p.kind === 'cracked' && !/Mach Bike/.test(p.steps[0])) fail(`${tag}: no Mach Bike step`);
          if (p.kind === 'cracked' && ![...seen].length) fail(`${tag}: no cracked floor on the route`);
          if (p.kind === 'cracked') {
            const e = P[P.length - 1];
            if (p.goal !== 'exit' ? Math.abs(e[0] - p.to[0]) + Math.abs(e[1] - p.to[1]) > 1 : (e[0] !== p.to[0] || e[1] !== p.to[1])) fail(`${tag}: doesn't finish at the goal`);
          }
          if (p.kind === 'thin') {
            // every thin tile of the room is walked exactly once, patch by patch (the stairs need all of it)
            let all = 0; for (const c of m.tiles) if (c === 't') all++;
            if (thinSteps !== all) fail(`${tag}: walks ${thinSteps} thin tiles of ${all}`);
            if (seen.size !== all) fail(`${tag}: ${seen.size} different thin tiles of ${all}`);
            if (!(p.parts || []).length) fail(`${tag}: no patches listed`);
          }
        }
      });
    }
  }
  console.log(`${found.length} puzzle routes: ${JSON.stringify(kinds)}`);
  if (!found.length) fail('no puzzle found: the solver found nothing');
  // the map page draws the route, its steps, and the list of puzzles
  for (const [lid, m, i] of found) {
    for (const hash of [`pz:${m.map}:${i}`, 'all']) {
      app.ctx.location.hash = `#/spot/${lid}/${hash}`;
      await renderSpot(lid, hash);
      const h = app.view.innerHTML || '';
      if (!h.includes('class="spotpuzzles"')) fail(`${lid} ${m.map}: no puzzle buttons`);
      if (hash !== 'all') {
        if (!h.includes('stroke="var(--map-puzzle)"')) fail(`${lid} ${m.map} #${i}: route not drawn`);
        if (!h.includes('class="card spotpuzzle"')) fail(`${lid} ${m.map} #${i}: no written steps`);
        if ((h.match(/<svg class="spotmap"/g) || []).length !== 1) fail(`${lid} ${m.map} #${i}: not one map`);
      }
    }
  }
  if (fails.length) { console.error(fails.slice(0, 40).join('\n')); console.error(`${fails.length} problems`); process.exit(1); }
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
