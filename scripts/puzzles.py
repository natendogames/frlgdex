"""Puzzle solutions drawn on the maps: step-by-step routes through the floors that need one.

Same file in the FireRed/LeafGreen, Emerald and Seaglass repos. Called from mapdraw.write() for every drawn map; the
result goes into that map's data/itemmaps/<place>.json as `puzzles`, and itemmap.js draws the route on the map.

Everything is derived from the game's own tile data (metatile behaviours) and checked against the decomp's movement
code, not typed in:
  ice      MB_ICE: once on it you slide in the direction you stepped until something blocks you or the ice ends
           (src/field_player_avatar.c ForcedMovement_Slip).
  spin     MB_SPIN_* arrows push you along until MB_STOP_SPINNING or a wall (FireRed/LeafGreen Rocket Hideout, Gym).
  thin     Sootopolis Gym thin ice: a step on it cracks it, a second step breaks it and drops you a floor. The stairs
           only appear once enough thin ice has been walked on (VAR_ICE_STEP_COUNT, see the map's scripts.inc): every
           thin tile of a section exactly once.
  cracked  MB_CRACKED_FLOOR (Sky Pillar, Mirage Tower, Granite Cave B1F): breaks after you step on it; ride the Mach Bike at
           top speed (CrackedFloorPerStepCallback drops you on any slower step), each tile once, and keep off the holes.

A route is a list of [x, y] tiles walked (for slides, also `stops`: which of them you stop on, and `dirs`: the way you
press at each stop) plus short text steps.
"""
import collections, re, sys

DIRS = {'U': (0, -1), 'D': (0, 1), 'L': (-1, 0), 'R': (1, 0)}
WORD = {'U': 'up', 'D': 'down', 'L': 'left', 'R': 'right'}

def wanders(ev):
    """A person who walks about (so can't be counted on to block a tile)."""
    mv = str(ev.get('movement_type', ''))
    return 'WANDER' in mv or 'WALK_' in mv or 'RUN_' in mv or 'PACE' in mv or 'JOG' in mv

class Floor:
    """Tile facts for one map, read from the behaviour names."""
    def __init__(self, world, name):
        self.w, self.h, self.cells = world.grid(name)
        names = {v: k for k, v in world.mb.items()}
        self.beh = lambda x, y: names.get(self.cells[y * self.w + x][2], '')
        self.coll = lambda x, y: self.cells[y * self.w + x][0]
        self.world = world
        m = world.maps[name]
        allw = {(e['x'], e['y']) for e in m.get('warp_events') or [] if isinstance(e.get('x'), int) and self.inside(e['x'], e['y'])}
        # an arrow warp (a doorway) only fires when you press the way it points, so walking along it is fine; a ladder,
        # cave mouth or other warp fires as soon as you stand on it
        self.allwarps = allw
        # warp pads: a warp that leads to another spot on this same map (Mossdeep Gym, Saffron Gym, Silph Co, Aqua Hideout panels);
        # doors between rooms drawn on one map (Petalburg Gym, the Regi chambers) aren't pads
        evs = m.get('warp_events') or []
        self.pads = {}
        for e in evs:
            if not isinstance(e.get('x'), int) or e.get('dest_map') != m.get('id') or not self.inside(e['x'], e['y']): continue
            d = e.get('dest_warp_id')
            d = int(d) if str(d).isdigit() else None
            if d is not None and d < len(evs) and isinstance(evs[d].get('x'), int) and any(k in self.beh(e['x'], e['y']) for k in ('GYM_WARP', 'HIDEOUT_WARP', 'REGULAR_WARP')):
                self.pads[(e['x'], e['y'])] = (evs[d]['x'], evs[d]['y'])
        self.warps = {w for w in allw if 'ARROW_WARP' not in self.beh(*w)}
        self.block, self.boulders = set(), []
        for ev in m.get('object_events') or []:
            if not isinstance(ev.get('x'), int): continue
            if 'PUSHABLE_BOULDER' in str(ev.get('graphics_id')): self.boulders.append((ev['x'], ev['y']))
            if wanders(ev): continue  # they move off
            self.block.add((ev['x'], ev['y']))
        self.surf = world.surfable | world.waterfall

    def inside(self, x, y): return 0 <= x < self.w and 0 <= y < self.h
    def kind(self, x, y):
        b = self.beh(x, y)
        if b in ('MB_ICE', 'MB_TRICK_HOUSE_PUZZLE_8_FLOOR'): return 'ice'  # (the Trick House's slippery floor works like ice)
        if b == 'MB_THIN_ICE': return 'thin'
        if b == 'MB_CRACKED_ICE': return 'crackedice'
        if b == 'MB_CRACKED_FLOOR': return 'cracked'
        if b in ('MB_CRACKED_FLOOR_HOLE', 'MB_FALL_WARP', 'MB_MT_PYRE_HOLE'): return 'hole'
        if b.startswith('MB_SPIN_'): return 'spin'
        if b == 'MB_STOP_SPINNING': return 'stop'
        return ''
    def open(self, x, y, ice_ok=True):
        """Can you stand here: not a wall, water, ledge, person or hole."""
        if not self.inside(x, y) or self.coll(x, y) or (x, y) in self.block: return False
        c = self.cells[y * self.w + x][2]
        if c in self.surf or c in self.world.jump: return False
        return self.kind(x, y) != 'hole'

def spin_dir(beh):
    return {'MB_SPIN_RIGHT': 'R', 'MB_SPIN_LEFT': 'L', 'MB_SPIN_UP': 'U', 'MB_SPIN_DOWN': 'D'}.get(beh)

def move(f, p, d):
    """Step from p in direction d. Returns (landing tile, tiles crossed) or None if the first step is blocked.
    Ice and spin tiles keep carrying you; anything else is a single step."""
    dx, dy = DIRS[d]
    x, y = p[0] + dx, p[1] + dy
    if not f.open(x, y): return None
    path = [(x, y)]
    last = None  # the direction a spin tile last pushed you
    while True:
        k = f.kind(x, y)
        if (x, y) in f.warps: break  # stepping on a door takes you through
        if k == 'ice': pass
        elif k == 'spin':
            d = spin_dir(f.beh(x, y)); last = d
        elif k == 'stop': break
        elif last: pass  # still carried the way the last arrow pointed
        else: break
        dx, dy = DIRS[d]
        nx, ny = x + dx, y + dy
        if not f.open(nx, ny) or f.kind(nx, ny) in ('thin', 'crackedice'): break
        x, y = nx, ny
        path.append((x, y))
        if len(path) > f.w * f.h: break
    return (x, y), path

def uses_forced(f, tiles):
    return any(f.kind(*t) in ('ice', 'spin') for t in tiles)

def bfs_slide(f, start, goals):
    """Shortest list of stops from start to each goal tile (a set of stand tiles), by the real movement rules."""
    prev, q = {start: None}, collections.deque([start])
    while q:
        p = q.popleft()
        if p in f.warps and p != start: continue  # you'd already be through the door
        for d in 'UDLR':
            r = move(f, p, d)
            if not r or r[0] in prev: continue
            prev[r[0]] = (p, d, r[1]); q.append(r[0])
    return prev

def route(prev, end):
    seq = []
    while prev[end]:
        p, d, tiles = prev[end]
        seq.append((p, d, tiles)); end = p
    return seq[::-1]

def runs(seq):
    """Text steps from a list of (from, direction, tiles crossed): plain steps in one direction are merged, slides are
    one step each (press one way and you carry on)."""
    out, walk = [], None
    def flush():
        nonlocal walk
        if walk: out.append(f"Walk {WORD[walk[0]]} {walk[1]} tile{'s' if walk[1] != 1 else ''}"); walk = None
    for p, d, tiles in seq:
        n = len(tiles)
        if n == 1:
            if walk and walk[0] == d: walk[1] += 1
            else: flush(); walk = [d, 1]
        else:
            flush()
            out.append(f"Press {WORD[d]}: you slide {n} tiles")
    flush()
    return out

def walk_runs(path):
    """Text for a tile-by-tile route: 'Up 3, right 2, ...'."""
    out, cur, n = [], None, 0
    for a, b in zip(path, path[1:]):
        d = {(0, -1): 'U', (0, 1): 'D', (-1, 0): 'L', (1, 0): 'R'}[(b[0] - a[0], b[1] - a[1])]
        if d == cur: n += 1
        else:
            if cur: out.append(f"{WORD[cur].capitalize()} {n}")
            cur, n = d, 1
    if cur: out.append(f"{WORD[cur].capitalize()} {n}")
    return out

def walk_bfs(f, start, avoid=(), no_cracked=False):
    """Plain shortest walk (no sliding); every tile once, so a cracked floor is only stepped on once."""
    prev, q = {start: None}, collections.deque([start])
    while q:
        p = q.popleft()
        for d in DIRS.values():
            n = (p[0] + d[0], p[1] + d[1])
            if n in prev or not f.open(*n) or n in avoid: continue
            if f.kind(*n) in ('thin', 'crackedice', 'ice', 'spin') or (no_cracked and f.kind(*n) == 'cracked'): continue
            prev[n] = p
            if n not in f.warps: q.append(n)  # a ladder or door takes you off the map: it can end a route, not cross one
    return prev

def trace(prev, end):
    out = []
    while end is not None: out.append(end); end = prev[end]
    return out[::-1]

def hamilton(tiles, start, ends, limit=3_000_000):
    """A path that visits every tile of `tiles` exactly once, from start to one of `ends` (4-neighbour steps)."""
    tiles = set(tiles)
    nb = {t: [(t[0] + dx, t[1] + dy) for dx, dy in DIRS.values() if (t[0] + dx, t[1] + dy) in tiles] for t in tiles}
    n = len(tiles); seen = {start}; path = [start]; steps = [0]
    def free(t): return sum(1 for u in nb[t] if u not in seen)
    def conn():
        # everything left is still one piece with the head of the path
        rest = tiles - seen
        if not rest: return True
        s = [u for u in nb[path[-1]] if u in rest]
        if not s: return False
        got, st = {s[0]}, [s[0]]
        while st:
            t = st.pop()
            for u in nb[t]:
                if u in rest and u not in got: got.add(u); st.append(u)
        return len(got) == len(rest)
    def go():
        steps[0] += 1
        if steps[0] > limit: return False
        if len(path) == n: return path[-1] in ends
        for u in sorted((u for u in nb[path[-1]] if u not in seen), key=free):
            if u in ends and len(path) < n - 1: continue
            seen.add(u); path.append(u)
            if conn() and go(): return True
            seen.discard(u); path.pop()
        return False
    return list(path) if go() else None

def thin_sections(f):
    """Connected patches of thin ice."""
    thin = {(x, y) for y in range(f.h) for x in range(f.w) if f.kind(x, y) == 'thin'}
    out = []
    while thin:
        seed = thin.pop(); comp, st = {seed}, [seed]
        while st:
            t = st.pop()
            for dx, dy in DIRS.values():
                u = (t[0] + dx, t[1] + dy)
                if u in thin: thin.discard(u); comp.add(u); st.append(u)
        out.append(comp)
    return out

def solve(world, name, items, order_start=None, people=(), gifts=()):
    out = solve_all(world, name, items, order_start, people, gifts)
    if out:
        f = Floor(world, name)
        for p in out: p['warps'] = sorted([list(w) for w in f.warps])  # the warp tiles that fire as soon as you step on them
    return out

def solve_all(world, name, items, order_start=None, people=(), gifts=()):
    """The puzzles on one map: a list of {kind, title, from, to, path, steps, ...}. `items`: [{'x','y','name'}]."""
    g = world.grid(name)
    if not g: return []
    # Sky Pillar loads its clean layout on a first visit: with that layout missing from the data (Seaglass, whose ROM
    # dump only holds the layouts maps point at) the tiles here would be the wrong floor, so no route is drawn
    if name.startswith('SkyPillar') and f'LAYOUT_SKY_PILLAR_{name[10:].upper()}_CLEAN' not in world.layouts: return []
    f = Floor(world, name)
    kinds = {f.kind(x, y) for y in range(f.h) for x in range(f.w)}
    m = world.maps[name]
    warps = sorted(f.allwarps)
    starts = ([order_start] if order_start else []) + [w for w in warps if w != order_start]
    if not kinds & {'ice', 'spin', 'thin', 'cracked'} and not f.boulders and not f.pads:
        out = []
        goals = []
        for it in items + list(people) + list(gifts):  # (a person stands still: you stop beside them)
            st = {(it['x'] + dx, it['y'] + dy) for dx, dy in DIRS.values()}
            goals.append((it['name'], {t for t in st if f.inside(*t) and f.open(*t)}, 'item', (it['x'], it['y'])))
        return entry_puzzles(world, name, f, starts, goals, out)
    out = []
    goals = []  # (label, stand tiles, kind)
    for w in warps:
        if w not in f.pads: goals.append(('the way out at', {w}, 'exit', w))  # (a pad is a way across, not a way out)
    for it in items:
        st = {(it['x'] + dx, it['y'] + dy) for dx, dy in DIRS.values()}
        goals.append((it['name'], {t for t in st if f.inside(*t) and f.open(*t)}, 'item', (it['x'], it['y'])))
    for it in people:  # trainers stand still, so you stop next to them
        st = {(it['x'] + dx, it['y'] + dy) for dx, dy in DIRS.values()}
        goals.append((it['name'], {t for t in st if f.inside(*t) and f.open(*t)}, 'trainer', (it['x'], it['y'])))
    if f.boulders: out += boulder_puzzles(world, name, f, starts, goals)
    out += pad_puzzles(world, name, f, starts, goals)
    if kinds & {'ice', 'spin'}:
        kind = 'ice' if 'ice' in kinds else 'spin'
        for s in starts[:6]:  # from where you come in first, then the other doors
            prev = bfs_slide(f, s, None)
            for label, stand, gk, pos in goals:
                if pos == s or any(o['to'] == list(pos) for o in out): continue  # one route per goal
                hit = [t for t in stand if t in prev]
                if not hit: continue
                end = min(hit, key=lambda t: len(route(prev, t)))
                seq = route(prev, end)
                if len(seq) < 3 or not uses_forced(f, [t for _, _, tl in seq for t in tl]): continue
                pts, stops, dirs, marks = [list(s)], [0], [], []
                for _, d, tl in seq:  # every tile crossed, with the legs' stops marked
                    pts += [list(t) for t in tl]; stops.append(len(pts) - 1); dirs.append(d)
                    if len(tl) > 1: marks.append(len(pts) - 1)
                out.append({'kind': kind, 'from': list(s), 'to': list(pos), 'goal': gk, 'name': label if gk != 'exit' else None,
                            'path': pts, 'stops': stops, 'dirs': dirs, 'marks': marks + ([len(pts) - 1] if (len(pts) - 1) not in marks else []), 'steps': runs(seq)})
    if 'thin' in kinds and world.game == 'emerald' and name.startswith('SootopolisCity_Gym'):  # (FireRed's Icefall thin ice never breaks)
        out += thin_ice(world, name, f, starts)
    if 'cracked' in kinds:
        for s in starts[:6]:
            prev = walk_bfs(f, s)
            for label, stand, gk, pos in goals:
                hit = [t for t in stand | {pos} if t in prev and (gk == 'exit' or t != pos)]
                if not hit or pos == s: continue
                end = min(hit, key=lambda t: len(trace(prev, t)))
                p = trace(prev, end)
                if not any(f.kind(*t) == 'cracked' for t in p): continue
                if any(t in walk_bfs(f, s, no_cracked=True) for t in stand | {pos} if gk == 'exit' or t != pos): continue  # a way round
                if any(o['from'] == list(pos) and o['to'] == list(s) for o in out) and gk == 'exit': continue  # same trip the other way
                out.append({'kind': 'cracked', 'from': list(s), 'to': list(pos), 'goal': gk, 'name': label if gk != 'exit' else None,
                            'path': [list(t) for t in p], 'steps': ['Ride the Mach Bike and hold B the whole way (a slower step drops you through the floor)'] + walk_runs(p)})
    out += entry_puzzles(world, name, f, starts, goals, out)
    return out[:8]

def entry_puzzles(world, name, f, starts, goals, done):
    """Parts of a floor you can only walk to from another way in: a warp on another map (Silph Co's 7F pad lands in 11F's
    walled-off west half). The route starts at that warp's landing tile and says where the warp is."""
    # Silph Co's Card Key doors are drawn shut here, which would make most of a floor look cut off; with them counted as open
    # (checked floor by floor against the warp events) 11F's west half is the one part with no other way in
    if name != 'SilphCo_11F' or len(starts) < 2 or f.boulders or f.pads: return []
    # the way up from the floor below is the map's first warp: that is the part of the floor you walk into
    evs = world.maps[name].get('warp_events') or []
    first = next(((e['x'], e['y']) for e in evs[:1] if isinstance(e.get('x'), int)), starts[0])
    main = walk_bfs(f, first)
    out = []
    for s in [t for t in starts if t != first]:
        reg = walk_bfs(f, s)
        if s in main: continue  # the same part of the floor
        ev = next((e for e in world.maps[name].get('warp_events') or [] if (e.get('x'), e.get('y')) == s), None)
        dest = str((ev or {}).get('dest_map', '')).replace('MAP_', '')
        dm = next((v for v in world.maps.values() if v.get('id') == (ev or {}).get('dest_map')), None)
        dn = next((k for k, v in world.maps.items() if v is dm), '')
        dest = re.sub(r'(?<=[a-z])(?=[A-Z0-9])', ' ', dn.replace('_', ' ')).replace('Silph Co', 'Silph Co.')
        pad = None
        if dm:
            wi = str((ev or {}).get('dest_warp_id', ''))
            dw = dm.get('warp_events') or []
            if wi.isdigit() and int(wi) < len(dw): pad = (dw[int(wi)]['x'], dw[int(wi)]['y'])
        for label, stand, gk, pos in goals:
            if gk == 'exit' or pos == s or pos in main or any(t in main for t in stand) or any(o['to'] == list(pos) for o in done + out): continue
            hit = [t for t in stand if t in reg]
            if not hit: continue
            end = min(hit, key=lambda t: len(trace(reg, t)))
            pth = trace(reg, end)
            out.append({'kind': 'entry', 'from': list(s), 'to': list(pos), 'goal': gk, 'name': label, 'path': [list(t) for t in pth],
                        'steps': [f"You can't walk here from the stairs: take the warp on {dest}{f' at {pad[0]},{pad[1]}' if pad else ''}, which lands you at {s[0]},{s[1]} on this floor"] + walk_runs(pth)})
    return out

def thin_ice(world, name, f, starts):
    """Sootopolis Gym: cover each patch of thin ice once, patch by patch, from where you come in towards the stairs."""
    secs = thin_sections(f)
    if not secs or not starts: return []
    # the order you meet them: nearest to the entrance first
    s = starts[0]
    secs.sort(key=lambda c: min(abs(t[0] - s[0]) + abs(t[1] - s[1]) for t in c), reverse=False)
    # patches are met going from the entrance up the room: sort by distance from the start along y
    secs.sort(key=lambda c: -max(t[1] for t in c))
    parts, conn, here = [], [], s
    for c in secs:
        reg = walk_bfs(f, here)  # where you can walk to without touching thin ice
        near = lambda t: [(t[0] + dx, t[1] + dy) for dx, dy in DIRS.values()]
        entry = [t for t in c if any(u in reg for u in near(t))]
        ends = {t for t in c if any(f.open(*u) and u not in c and u not in reg and f.kind(*u) != 'thin' for u in near(t))}
        best = None
        for e0 in entry:
            h = hamilton(c, e0, ends - {e0} if len(c) > 1 else ends)
            if h: best = h; break
        if not best: return []
        u = next(u for u in near(best[0]) if u in reg)
        conn.append(trace(walk_bfs(f, here), u))
        parts.append(best)
        # next stop: walk on from the last tile
        nxt = [u for u in near(best[-1]) if f.open(*u) and u not in c and u not in reg and f.kind(*u) != 'thin']
        here = nxt[0]
    flat = [t for h in parts for t in h]
    pts = []
    for cw, h in zip(conn, parts): pts += [list(t) for t in cw] + [list(t) for t in h]
    pts.append(list(here))
    steps = [f"{len(h)} thin-ice tiles in this patch, each one once: " + ', '.join(walk_runs(h)) for h in parts]
    return [{'kind': 'thin', 'from': list(s), 'to': list(here), 'goal': 'stairs', 'name': None, 'path': pts, 'steps': steps,
             'parts': [[list(t) for t in h] for h in parts]}]

# ---------- Strength boulders ----------
def switch_tiles(world, name, f):
    """FireRed/LeafGreen floor switches: pushing a boulder onto a MB_STRENGTH_BUTTON tile runs that tile's coord-event
    script, which opens barrier tiles with `setmetatile x, y, ..., 0` (collision off). {button tile: [opened tiles]}."""
    import os, re
    out = {}
    file = world.P('data/maps', name, 'scripts.inc')
    text = open(file, encoding='utf-8').read() if os.path.exists(file) else ''
    for e in world.maps[name].get('coord_events') or []:
        if not isinstance(e.get('x'), int) or f.beh(e['x'], e['y']) != 'MB_STRENGTH_BUTTON': continue
        m = re.search(r'^' + re.escape(str(e.get('script'))) + r':+\n(.*?)(?=^\w+:|\Z)', text, re.S | re.M)
        body = m.group(1) if m else ''
        out[(e['x'], e['y'])] = [(int(a), int(b)) for a, b in re.findall(r'setmetatile\s+(\d+),\s*(\d+),\s*\w+,\s*0\b', body)]
    return out

def boulder_puzzles(world, name, f, starts, goals, cap=2500):
    """Shortest push sequences to reach what you can't walk to. A boulder moves one tile when you walk into it, if the
    tile beyond is free (a wall, another boulder, a person, a door or a ledge stops it); in FireRed/LeafGreen one pushed
    into a hole (MB_FALL_WARP) drops out of the room, and one pushed onto a floor switch opens its barrier."""
    if len(f.boulders) > 9: return []
    sw = switch_tiles(world, name, f)
    walls = lambda x, y: not f.inside(x, y) or f.coll(x, y) or (x, y) in f.block - set(f.boulders)
    def elev(x, y): return f.cells[y * f.w + x][1]
    def can(a, b):  # a step from tile a to tile b: the elevations must agree (0 and 15 go with anything)
        ea, eb = elev(*a), elev(*b)
        return ea in (0, 15) or eb in (0, 15) or ea == eb
    barrier = {t for ts in sw.values() for t in ts}  # shut by the map's on-load script until a switch opens them
    def floor_ok(x, y, opened):
        if not f.inside(x, y): return False
        if (x, y) in opened: return True
        if (x, y) in barrier: return False
        if f.coll(x, y) or (x, y) in f.block - set(f.boulders): return False
        c = f.cells[y * f.w + x][2]
        return c not in f.surf and c not in f.world.jump
    out = []
    for s in starts[:6]:
        init = (frozenset(f.boulders), frozenset())
        def region(state, src):
            bl, opened = state
            seen, st = {src}, [src]
            while st:
                p = st.pop()
                for dx, dy in DIRS.values():
                    n = (p[0] + dx, p[1] + dy)
                    if n in seen or n in bl or not floor_ok(*n, opened) or not can(p, n): continue
                    if f.kind(*n) == 'hole' or n in f.warps: continue
                    seen.add(n); st.append(n)
            return seen
        def canon(reg): return min(reg)
        r0 = region(init, s)
        parent, key0 = {}, (init, canon(r0))
        parent[key0] = None
        q, found, n = collections.deque([(init, s, r0)]), {}, 0
        for label, stand, gk, gp in goals:  # what you can already walk to needs no pushing: no route for it
            if any(t in r0 for t in stand | ({gp} if gk == 'exit' else set())): found[gp] = None
        while q and n < cap:
            state, pos, reg = q.popleft(); n += 1
            k = (state, canon(reg))
            for label, stand, gk, gp in goals:
                if gp in found or gp == s: continue
                hit = [t for t in stand | ({gp} if gk == 'exit' else set()) if t in reg]
                if hit: found[gp] = (k, label, gk, hit[0])
            if len(found) == len(goals): break
            bl, opened = state
            for b in bl:
                for d, (dx, dy) in DIRS.items():
                    stand = (b[0] - dx, b[1] - dy); dest = (b[0] + dx, b[1] + dy)
                    if stand not in reg or not f.inside(*dest): continue
                    hole = f.kind(*dest) == 'hole' and f.world.game == 'frlg'
                    if not hole and (not floor_ok(*dest, opened) or dest in bl or dest in f.warps or f.kind(*dest) == 'hole' or not can(b, dest)): continue
                    if hole and (dest in bl or not can(b, dest)): continue
                    nb = (bl - {b}) | (set() if hole else {dest})
                    nop = opened | frozenset(sw.get(dest, ())) if dest in sw and not hole else opened
                    ns = (frozenset(nb), frozenset(nop))
                    nreg = region(ns, b)  # you end up where the boulder was
                    k2 = (ns, canon(nreg))
                    if k2 in parent: continue
                    parent[k2] = (k, (b, d, stand, dest, hole))
                    q.append((ns, b, nreg))
        for gp, got in found.items():
            if got is None: continue
            k, label, gk, end = got
            steps = []
            while parent[k]:
                k, push = parent[k][0], parent[k][1]
                steps.append(push)
            steps.reverse()
            if not steps: continue
            if any(o['to'] == list(gp) for o in out): continue
            out.append({'kind': 'boulder', 'from': list(s), 'to': list(gp), 'goal': gk, 'name': label if gk != 'exit' else None,
                        'pushes': [{'boulder': list(b), 'dir': d, 'by': list(st), 'to': list(de), 'hole': h,
                                   **({'opens': [list(t) for t in sw[de]]} if de in sw and not h else {})} for b, d, st, de, h in steps],
                        'path': [list(s), list(end)], 'steps': push_text(steps),
                        **({'shut': sorted(list(t) for t in barrier)} if barrier else {}),
                        'elev': ''.join('%x' % (f.cells[i][1] & 15) for i in range(f.w * f.h))})
    return out[:6]

def push_text(steps):
    """Merge pushes of one boulder in one direction: 'Boulder at x,y: push it right 3 tiles'."""
    out, i = [], 0
    while i < len(steps):
        b, d, st, de, h = steps[i]
        j, n = i, 1
        while j + 1 < len(steps) and steps[j + 1][1] == d and steps[j + 1][0] == steps[j][3] and not steps[j][4]: j += 1; n += 1
        last = steps[j]
        out.append(f"Stand at {st[0]},{st[1]} and push the boulder at {b[0]},{b[1]} {WORD[d]} {n} tile{'s' if n != 1 else ''}" + (' into the hole' if last[4] else ''))
        i = j + 1
    return out

# ---------- warp pads ----------
def pad_puzzles(world, name, f, starts, goals):
    """Rooms joined by warp pads on the same map: stepping onto a pad puts you on its partner (src/field_control_avatar.c
    runs the warp event at that tile; the pairs are the map's warp_events). The walk that reaches a goal you can't walk
    to, as tiles with the jump marked (`jumps`: indexes into `path` of each pad stepped on, the next tile being where
    you land)."""
    if not f.pads: return []
    out = []
    for s in starts[:6]:
        prev, q = {s: None}, collections.deque([s])  # prev[tile] = (from tile, stepped onto pad?)
        while q:
            p = q.popleft()
            for dx, dy in DIRS.values():
                n = (p[0] + dx, p[1] + dy)
                if not f.open(*n) or f.kind(*n) in ('thin', 'crackedice', 'ice', 'spin') or (n in f.allwarps and n not in f.pads):
                    continue
                land = f.pads.get(n)
                dest = land if land else n
                if dest in prev or (land and not f.open(*land) and land not in f.allwarps): continue
                prev[dest] = (p, n if land else None); q.append(dest)
        plain = walk_bfs(f, s)
        for label, stand, gk, pos in goals:
            if pos == s or any(o['to'] == list(pos) for o in out): continue
            hit = [t for t in stand | ({pos} if gk == 'exit' else set()) if t in prev]
            if not hit or any(t in plain for t in hit): continue  # reachable on foot: no puzzle
            end = min(hit, key=lambda t: len(trace({k: (v[0] if v else None) for k, v in prev.items()}, t)))
            seq, t = [], end
            while prev[t]:
                p0, pad = prev[t]; seq.append((p0, pad, t)); t = p0
            seq.reverse()
            path, jumps = [list(s)], []
            for p0, pad, t in seq:
                if pad:  # walk onto the pad, then appear at its partner
                    path.append(list(pad)); jumps.append(len(path) - 1); path.append(list(t))
                else: path.append(list(t))
            steps, run = [], [path[0]]
            for k in range(1, len(path)):
                if k - 1 in jumps:
                    if len(run) > 1: steps.append('Walk ' + ', '.join(w.lower() for w in walk_runs(run)))
                    steps.append(f"Step on the warp pad at {path[k - 1][0]},{path[k - 1][1]}: you appear at {path[k][0]},{path[k][1]}")
                    run = [path[k]]
                elif k - 1 in [j + 1 for j in jumps]: run = [path[k - 1], path[k]]
                else: run.append(path[k])
            if len(run) > 1: steps.append('Walk ' + ', '.join(w.lower() for w in walk_runs(run)))
            out.append({'kind': 'warp', 'from': list(s), 'to': list(pos), 'goal': gk, 'name': label if gk != 'exit' else None,
                        'path': path, 'jumps': jumps, 'steps': steps})
    return out[:12]
