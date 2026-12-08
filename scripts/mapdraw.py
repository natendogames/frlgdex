"""Place maps: a simple drawing of every map in a place, with its items and trainers, so the app can show exactly where
a hidden item or a trainer is.

Drawn from the game's own tile data (collision and tile behaviour), not its artwork: one letter per tile, plus markers
for doors, signs, people, trainers and items. Shared by the FireRed/LeafGreen, Emerald and Seaglass builds (same file
in each repo). Writes data/itemmaps/<location id>.json, which the app loads when you open a map, and marks each item
that has a spot with map: true.

Exits: every door and walkable map edge gets a label with where it leads (exits()), linking to that map.

Special spots (special, ground): one-off wild battles (legendaries, Kecleon, Pokémon disguised as item balls) and
berry trees come from the build as markers; Dive spots and Mach/Acro Bike tiles are worked out here from tile
behaviour, as runs along a row ([x, y, length, kind], kind d dive, m Mach Bike, r Acro Bike), drawn over the tiles.

Puzzles: puzzles.solve() adds step-by-step routes for ice, spin, thin-ice and cracked-floor floors (see puzzles.py).

Tile letters: t thin ice, x cracked ice, k cracked floor, o hole (you fall), arrows spin tiles, S spin stop. # blocked (walls, trees, rocks, buildings), . walkable, g tall grass, w water, f waterfall, s sand,
i ice, l ledge (jump down).
"""
import collections, heapq, json, os
import puzzles

# ledge tiles (jump over in one direction only): l = down (south), » east, « west, ⌃ north
LEDGE = {'S': 'l', 'E': '»', 'W': '«', 'N': '⌃'}
LEDGE_DIR = {v: k for k, v in LEDGE.items()}

def step_ok(world, cells, w, ax, ay, bx, by):
    """Can you walk from tile a to the adjacent tile b (both on the map)? Two tiles of different height (neither 0 or
    15, which are ramps and flat floors) can't be walked between, except in water. Collision and ledges are the caller's:
    only tiles the reach walk stood on are used, and ledges are hopped in their own direction only."""
    ca, cb = cells[ay * w + ax], cells[by * w + bx]
    if ca[2] in world.surfable or cb[2] in world.surfable: return True
    return not (ca[1] != cb[1] and ca[1] not in (0, 15) and cb[1] not in (0, 15))

def _classes(world):
    names = {v: k for k, v in world.mb.items()}
    def cls(coll, beh):
        n = names.get(beh, '')
        if n == 'MB_TRICK_HOUSE_PUZZLE_8_FLOOR': return 'i'
        if n == 'MB_THIN_ICE': return 't'
        if n == 'MB_CRACKED_ICE': return 'x'
        if n == 'MB_CRACKED_FLOOR': return 'k'
        if n in ('MB_CRACKED_FLOOR_HOLE', 'MB_FALL_WARP', 'MB_MT_PYRE_HOLE'): return 'o'
        if n.startswith('MB_SPIN_'): return {'RIGHT': '→', 'LEFT': '←', 'UP': '↑', 'DOWN': '↓'}[n[8:]]
        if n == 'MB_STOP_SPINNING': return 'S'
        if beh in world.waterfall: return 'f'
        if beh in world.surfable: return 'w'
        if beh in world.jump: return LEDGE[world.jump[beh]]
        if coll: return '#'
        if 'TALL_GRASS' in n or 'LONG_GRASS' in n or n == 'MB_ASHGRASS': return 'g'
        if 'SAND' in n: return 's'
        if 'ICE' in n: return 'i'
        return '.'
    return cls

# which way a trainer looks, from their movement type: one letter per direction (u, d, l, r); turning, wandering and
# hidden trainers look every way
def facing(mt, tt=''):
    mt = (mt or '').upper()
    if any(k in (tt or '').upper() for k in ('BURIED', 'SEE_ALL')): return 'udlr'
    if any(k in mt for k in ('ROTATE', 'LOOK_AROUND', 'WANDER', 'SEQUENCE', 'COPY_PLAYER', 'DISGUISE', 'BURIED', 'INVISIBLE')): return 'udlr'
    words = mt.replace('MOVEMENT_TYPE_', '').split('_')
    out = ''.join(c for w, c in (('UP', 'u'), ('DOWN', 'd'), ('LEFT', 'l'), ('RIGHT', 'r')) if w in words)
    return out or 'udlr'

# how far a trainer sees each way: out from them until something stops them (a wall, a change of height, another person)
def sight_tiles(world, name, x, y):
    """The tiles a trainer standing at x, y sees you from (empty if they don't spot you: a trainer you talk to)."""
    ev = next((e for e in world.maps[name].get('object_events') or [] if e.get('x') == x and e.get('y') == y
               and e.get('trainer_type', 'TRAINER_TYPE_NONE') not in ('TRAINER_TYPE_NONE', '0')), None)
    if not ev: return []
    try: see = int(str(ev.get('trainer_sight_or_berry_tree_id', 0)), 0)
    except ValueError: see = 0
    if see <= 0: return []
    rays = sight_rays(world, name, x, y, facing(ev.get('movement_type'), ev.get('trainer_type')), see)
    return [(x + dx * k, y + dy * k) for f, n in rays.items() for dx, dy in [{'u': (0, -1), 'd': (0, 1), 'l': (-1, 0), 'r': (1, 0)}[f]] for k in range(1, n + 1)]

def sight_rays(world, name, x, y, face, see):
    g = world.grid(name)
    if not g: return {}
    w, h, cells = g
    people = {(e['x'], e['y']) for e in world.maps[name].get('object_events') or [] if isinstance(e.get('x'), int)} - {(x, y)}
    e0, out = cells[y * w + x][1], {}
    for f in face:
        dx, dy = {'u': (0, -1), 'd': (0, 1), 'l': (-1, 0), 'r': (1, 0)}[f]
        n = 0
        for k in range(1, see + 1):
            tx, ty = x + dx * k, y + dy * k
            if not (0 <= tx < w and 0 <= ty < h) or (tx, ty) in people: break
            c = cells[ty * w + tx]
            if c[0] or (c[1] not in (0, 15) and e0 not in (0, 15) and c[1] != e0): break
            n = k
        if n: out[f] = n
    return out

# tiles where wild Pokémon can appear: land (1) or water (2), from the tile's behaviour (Emerald: grass, long grass,
# deep sand, cave floor, ash, footprints, indoor encounter tiles; any surfable water) or, in FireRed/LeafGreen, the
# encounter type stored with each tile
ENC_LAND = {'MB_TALL_GRASS', 'MB_LONG_GRASS', 'MB_UNUSED_05', 'MB_DEEP_SAND', 'MB_CAVE', 'MB_INDOOR_ENCOUNTER', 'MB_ASHGRASS', 'MB_FOOTPRINTS'}
# which kinds of wild tile have Pokémon here: '1' land (grass, cave floor), '2' water (Surf, rods, Dive) -- the place's
# list for this area, the same one the app shows when you tap a tile
LAND_M, WATER_M = {'grass'}, {'surf', 'old-rod', 'good-rod', 'super-rod', 'dive'}
def wild_kinds(loc, area):
    encs = loc.get('encounters') or []
    here = [e for e in encs if not e.get('area') or e['area'] == area] or (encs if area == 'Outside' else [])
    return ({'1'} if any(e['method'] in LAND_M for e in here) else set()) | ({'2'} if any(e['method'] in WATER_M for e in here) else set())

def enc_tiles(world, name, kinds=('1', '2')):
    g = world.grid(name)
    if not g: return ''
    w, h, cells = g
    names = {v: k for k, v in world.mb.items()}
    out = []
    raw = _raw_enc(world, name)
    cls = _classes(world)
    for i, c in enumerate(cells):
        if raw is not None:
            # only tiles you can really stand or swim on, drawn as land or water
            t = cls(c[0], c[2])
            out.append('2' if raw[i] == 2 and t in 'wf' else '1' if raw[i] == 1 and t not in '#wf' else '0')
        elif c[2] in world.surfable and c[2] not in world.waterfall: out.append('2')
        elif names.get(c[2], '') in ENC_LAND: out.append('1')
        else: out.append('0')
    out = [c if c in kinds else '0' for c in out]
    # run lengths: "0x40,1x3,..." keeps the files small
    rl, prev, n = [], None, 0
    for ch in out + [None]:
        if ch == prev: n += 1; continue
        if prev is not None: rl.append(f'{prev}x{n}')
        prev, n = ch, 1
    return ','.join(rl)

def _raw_enc(world, name):
    """FireRed/LeafGreen keep an encounter type (bits 24-26) in each tile's 32-bit attributes; None for Emerald."""
    lay = world.layouts.get(world.layout_always(name) or world.maps[name]['layout'])
    if not lay: return None
    tabs = []
    for ts in (lay['primary_tileset'], lay['secondary_tileset']):
        sym = world.ts_attr.get(ts)
        if sym not in world.attr_file: tabs.append([]); continue
        wd, f = world.attr_file[sym]
        if int(wd) != 32: return None
        raw = open(world.P(f), 'rb').read()
        tabs.append([(int.from_bytes(raw[i:i + 4], 'little') >> 24) & 7 for i in range(0, len(raw), 4)])
    raw = open(world.P(lay['blockdata_filepath']), 'rb').read()
    out = []
    for i in range(0, lay['width'] * lay['height'] * 2, 2):
        mid = int.from_bytes(raw[i:i + 2], 'little') & 0x3FF
        a, j = (tabs[0], mid) if mid < world.num_primary else (tabs[1], mid - world.num_primary)
        out.append(a[j] if j < len(a) else 0)
    mask = world.part_mask(name)
    if mask is not None: out = [v if (i % lay['width'], i // lay['width']) in mask else 0 for i, v in enumerate(out)]
    return out

def _zone_kinds(world):
    """Tile behaviour -> special zone: d deep water you can Dive in, m Mach Bike (muddy slopes, cracked floors),
    r Acro Bike (rails and bumpy slopes)."""
    out = {b: 'd' for b in getattr(world, 'diveable', ())}
    for k, v in world.mb.items():
        if k in ('MB_MUDDY_SLOPE', 'MB_CRACKED_FLOOR'): out[v] = 'm'
        elif k == 'MB_BUMPY_SLOPE' or k.endswith('_RAIL'): out[v] = 'r'
    return out

def dive_ok(world, name):
    """Can you Dive on this map? Only where the game lets you: a map with a dive connection (down to the sea floor), or
    a script that sets a dive warp. Deep water elsewhere (Aqua Hideout, Marine Cave, Navel Rock, the sea floor itself)
    is just water."""
    if 'Underwater' in name: return False  # the sea floor: every tile is deep water, you surface anywhere
    m = world.maps[name]
    if any(c.get('direction') == 'dive' for c in m.get('connections') or []): return True
    try: return 'setdivewarp' in open(world.script_path(name), encoding='utf-8').read()
    except OSError: return False

def zones(world, cells, w, h, kinds=None, dive=True):
    """Runs of special tiles along each row: [[x, y, length, kind], ...]."""
    kinds = kinds if kinds is not None else _zone_kinds(world)
    if not dive: kinds = {b: k for b, k in kinds.items() if k != 'd'}
    out = []
    for y in range(h):
        x = 0
        while x < w:
            k = kinds.get(cells[y * w + x][2])
            e = x + 1
            while k and e < w and kinds.get(cells[y * w + e][2]) == k: e += 1
            if k: out.append([x, y, e - x, k])
            x = e
    return out

def letter(i):
    return (letter(i // 26 - 1) if i >= 26 else '') + chr(65 + i % 26)

def place_walk(world, names, place_of, stops=None):
    """How a player walks a place (all its maps: a route and its houses, a cave's floors) on a first visit: in at the
    entrance (the first tile the reach walk stands on), along the main route to the exit that leads on in the story,
    through whatever doors, stairs and ladders that takes, stepping into each side branch (a dead end, a house, a floor
    that doesn't lead on) as you pass it, before carrying on.

    A place can be walked in parts, on separate trips: Route 104's south half on the way to Petalburg Woods, its north
    half after coming out of the woods; a Rock Smash or Surf area on a later visit. Each part is the connected stretch
    of tiles first reachable at the same story point, entered where the reach walk first stands in it. Parts go in the
    order you first set foot in them (story point, then the walk), and each part is walked as above.

    names: the place's maps. place_of(map) -> the place a map belongs to (None if none).
    Returns a sort key for a spot (map, x, y): its part, where along that part's main route you'd turn off for it,
    side branches before the main route at the same point, then steps from there."""
    order, best = getattr(world, 'order', {}), getattr(world, 'best', {})
    names = [n for n in names if n in world.maps and world.grid(n)]
    tiles = {k: o for k, o in order.items() if k[0] in set(names)}
    inf = (float('inf'), float('inf'), 1, 0, 0, 0)
    if not tiles: return lambda n, x, y: inf
    stage = {k: best.get(k, (0,))[0] for k in tiles}
    jumps = getattr(world, 'jump', {})
    by_const = world.by_const
    warp_to, conns = {}, {}
    for n in names:
        m = world.maps[n]
        for e in m.get('warp_events') or []:
            dn = by_const.get(e.get('dest_map'))
            wid = str(e.get('dest_warp_id'))
            if dn in world.maps and wid.isdigit():
                ws = world.maps[dn].get('warp_events') or []
                if int(wid) < len(ws): warp_to[(n, e['x'], e['y'])] = (dn, ws[int(wid)]['x'], ws[int(wid)]['y'])
        conns[n] = [(c['direction'], by_const.get(c.get('map')), c.get('offset', 0)) for c in m.get('connections') or []]
    def links(k):
        """Every tile you can step to from k, in this place or out of it."""
        n, x, y = k
        w, h, cells = world.grid(n)
        out = []
        for dname, (dx, dy) in (('S', (0, 1)), ('N', (0, -1)), ('E', (1, 0)), ('W', (-1, 0))):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                if step_ok(world, cells, w, x, y, nx, ny): out.append((n, nx, ny))
                if jumps.get(cells[ny * w + nx][2]) == dname: out.append((n, nx + dx, ny + dy))  # across a ledge, its way only
                continue
            for d, dm, off in conns[n]:
                if {'up': 'N', 'down': 'S', 'right': 'E', 'left': 'W'}.get(d) != dname or not dm or not world.grid(dm): continue
                dw, dh, _ = world.grid(dm)
                out.append((dm,) + {'N': (x - off, dh - 1), 'S': (x - off, 0), 'E': (0, y - off), 'W': (dw - 1, y - off)}[dname])
        if k in warp_to: out.append(warp_to[k])
        return out
    # the parts: same story point, connected
    part, parts = {}, []
    for k in sorted(tiles, key=tiles.get):
        if k in part: continue
        i = len(parts); part[k] = i; comp = [k]; q = collections.deque([k])
        while q:
            c = q.popleft()
            for n2 in links(c):
                if n2 in tiles and n2 not in part and stage[n2] == stage[k]: part[n2] = i; comp.append(n2); q.append(n2)
        parts.append(comp)
    here = min((world.stage_of_map(n) or 0) for n in names)
    outside = lambda n: world.maps[n].get('map_type') in ('MAP_TYPE_ROUTE', 'MAP_TYPE_TOWN', 'MAP_TYPE_CITY', 'MAP_TYPE_OCEAN_ROUTE')
    def walk_key(comp):
        if outside(comp[0][0]): return _part_key(world, comp[0], set(comp), links, place_of, here, stops or {})
        reg = set(comp)
        anchor = _part_key_anchor(world, comp[0], reg, links, place_of, here)
        def at(st):  # met on its own tile, or from beside it (a person on a tile you can't walk)
            n, x, y = st
            c = [anchor(q) for q in [st] + [(n, x + a, y + b) for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0))] if q in reg]
            return min(c) if c else (float('inf'), 1, 0, 0, 0)
        return at
    keys = [walk_key(comp) for comp in parts]
    def key(n, x, y):
        c = [(i,) + k((n, x, y)) for i, k in enumerate(keys)]
        c = [t for t in c if t[1] != float('inf')]
        return min(c) if c else inf
    return key

# Indoors (caves, gyms, towers) the walk numbers things by where along the main route you turn off for them, one floor at
# a time; outdoors (routes, towns) by the shortest tour (_part_key). The two are chosen by the map you walk in on.
def _part_key_anchor(world, ent, region, links, place_of, here):
    """Walk order inside one part of a place, entered at ent: (main-route index, 0 for a side branch / 1 on the route,
    steps from the route to the map the tile is on, steps from the route) for a tile of the part."""
    lid = place_of(ent[0])
    dist, prev, q, exits = {ent: 0}, {}, collections.deque([ent]), []
    while q:
        p = q.popleft()
        for n2 in links(p):
            if n2 in region:
                if n2 not in dist: dist[n2], prev[n2] = dist[p] + 1, p; q.append(n2)
            elif n2[0] in world.maps and place_of(n2[0]) != lid:
                exits.append((p, n2[0]))  # a door or map edge out of the place
    # the exit: one that leads on (to a place later in the story if there is one, else the one furthest from where you
    # came in), not the doorway you came in by
    far = [e for e in exits if dist[e[0]] > 6]
    ahead = [e for e in far if (world.stage_of_map(e[1]) or 0) > here]
    pick = max(ahead or far, key=lambda e: dist[e[0]], default=None)
    path, p = [], pick[0] if pick else ent  # a dead end (a house, a tower): it all branches off the way in
    while p != ent: path.append(p); p = prev[p]
    path.append(ent); path.reverse()
    # for every tile, where along the main route you turn off for it and how far in it is. Going through a door or
    # down a ladder counts as a long way here, so a tile goes with the route tiles on its own map if it can (Mt. Moon
    # 1F next to a ladder belongs to 1F's stretch of the route, not to wherever that ladder comes out further on).
    # A branch through a door is taken when you pass the door: everything behind it comes at the step you'd go in,
    # one map at a time.
    DOOR = 40
    best, heap, tick = {}, [], 0
    for i, p in enumerate(path):
        best[p] = (0, i, 0, 0, False)
        heap.append((0, i, tick, p)); tick += 1
    heapq.heapify(heap)
    while heap:
        c, i, _, p = heapq.heappop(heap)
        if best[p][0] != c or best[p][1] != i: continue
        _, _, steps, e, crossed = best[p]
        for n2 in links(p):
            if n2 not in region: continue
            cross = n2[0] != p[0]
            c2 = c + (DOOR if cross else 1)
            if n2 in best and (best[n2][0], best[n2][1]) <= (c2, i): continue
            s2 = steps + 1
            # e: the step you come onto this map at (the whole of one house or floor goes together), or for a tile
            # on the route's own map, the step you reach it at
            e2, x2 = (s2, True) if cross else (e, True) if crossed else (s2, False)
            best[n2] = (c2, i, s2, e2, x2)
            tick += 1; heapq.heappush(heap, (c2, i, tick, n2))
    on = set(path)
    # Outdoors you step into a house as you pass its door; inside a cave or building you see the rest of the floor
    # before taking a side ladder or stairs (Mt. Moon 1F's trainers before the Rocket down a side ladder): a branch
    # through a door off an indoor stretch of the route waits until that stretch's end.
    outdoor = lambda n: world.maps[n].get('map_type') in ('MAP_TYPE_ROUTE', 'MAP_TYPE_TOWN', 'MAP_TYPE_CITY', 'MAP_TYPE_OCEAN_ROUTE')
    run_end = list(range(len(path)))
    for j in range(len(path) - 2, -1, -1):
        if path[j + 1][0] == path[j][0]: run_end[j] = run_end[j + 1]
    def key(p):
        if p not in best: return (float('inf'), 1, 0, 0, 0)
        c, i, steps, e, crossed = best[p]
        later = crossed and not outdoor(path[i][0])
        if later: i = run_end[i]
        return (i, 1 if p in on else 0, int(later), e, steps)  # a side branch before the main route at the same point
    return key

def _part_key(world, ent, region, links, place_of, here, stops=None):
    stops = stops or {}
    """Walk order inside one part of a place, entered at ent: (main-route index, 0 for a side branch / 1 on the route,
    steps from the route to the map the tile is on, steps from the route) for a tile of the part."""
    lid = place_of(ent[0])
    dist, prev, q, exits = {ent: 0}, {}, collections.deque([ent]), []
    while q:
        p = q.popleft()
        for n2 in links(p):
            if n2 in region:
                if n2 not in dist: dist[n2], prev[n2] = dist[p] + 1, p; q.append(n2)
            elif n2[0] in world.maps and place_of(n2[0]) != lid:
                exits.append((p, n2[0]))  # a door or map edge out of the place
    # the exit: one that leads on (to a place later in the story if there is one, else the one furthest from where you
    # came in), not the doorway you came in by
    far = [e for e in exits if dist[e[0]] > 6]
    ahead = [e for e in far if (world.stage_of_map(e[1]) or 0) > here]
    pick = max(ahead or far, key=lambda e: dist[e[0]], default=None)
    path, p = [], pick[0] if pick else ent  # a dead end (a house, a tower): it all branches off the way in
    while p != ent: path.append(p); p = prev[p]
    path.append(ent); path.reverse()
    # The walk is a tour of the things to find and fight: the shortest way from the way in, through every one of them,
    # to the way on (so side branches are finished as you pass them, and a trainer and the item beside them come
    # together). The tour numbers the items and letters the trainers. It goes by the way you'd really walk: ledges only
    # down, a trainer is met where they spot you, outdoors a house is a short step in from its door, and inside a cave
    # or building you finish the floor you are on before a side ladder or stairs (a long way, so the rest of the floor
    # is nearer). If the rest is back up a ledge you came down, you walk round (a long way too).
    outdoor = lambda n: world.maps[n].get('map_type') in ('MAP_TYPE_ROUTE', 'MAP_TYPE_TOWN', 'MAP_TYPE_CITY', 'MAP_TYPE_OCEAN_ROUTE')
    def cost(a, b):
        if a[0] == b[0]: return 30 if abs(a[1] - b[1]) + abs(a[2] - b[2]) > 1 else 1  # a hop down a ledge: you can't come back up
        return 1 if outdoor(a[0]) and outdoor(b[0]) else 3 if outdoor(a[0]) or outdoor(b[0]) else 40
    def dists(src):
        dist, heap, tick = {src: 0}, [(0, 0, src)], 0
        while heap:
            c, _, p = heapq.heappop(heap)
            if dist[p] != c: continue
            for n2 in links(p):
                if n2 not in region: continue
                c2 = c + cost(p, n2)
                if c2 < dist.get(n2, 1 << 30): dist[n2] = c2; tick += 1; heapq.heappush(heap, (c2, tick, n2))
        return dist
    from_ent = dists(ent)
    BIG = 100000
    reps = {}  # thing -> the tile you meet it at: beside it, or where it sees you; the nearest to the way in
    for st, sees in stops.items():
        n, x, y = st
        near = [q for q in [st] + [(n, x + a, y + b) for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0))] if q in region]
        if near[:1] == [st]: near = [st]
        cand = [q for q in list(near) + [q for q in sees if q in region] if q in from_ent]
        if cand: reps[st] = min(cand, key=lambda q: (from_ent[q], q))
    things = sorted(reps)
    tiles = [ent] + [reps[st] for st in things] + ([pick[0]] if pick else [])
    k = len(things)
    D = [dists(t) if i else from_ent for i, t in enumerate(tiles)]
    def d(a, b): return D[a].get(tiles[b], BIG)
    end = k + 1 if pick else None
    seq = _tour(k, d, end)
    order_of = {things[i - 1]: n for n, i in enumerate(seq)}
    def key(st):
        return (order_of[st], 0, 0, 0, 0) if st in order_of else (float('inf'), 1, 0, 0, 0)
    return key

def _tour(k, d, end):
    """The shortest way to visit things 1..k, starting at node 0 and (if end) finishing at node end (= k + 1), given the
    cost d(a, b) of going from a to b (not symmetric: ledges). Exactly for up to 13 things, else nearest-first improved
    by reversing stretches and moving single things, from a few starts."""
    if k == 0: return []
    INF = float('inf')
    # Of the tours that are equally short, the one that gets to each thing soonest wins (a thing on the way in is
    # picked up on the way in, not on the way back): the length counts for M, each step also once for every thing
    # still to come.
    M = 100000
    fin = (lambda j: d(j, end) * M) if end else (lambda j: 0)
    if k <= 13:
        n = 1 << k
        dp = [[INF] * k for _ in range(n)]
        par = [[-1] * k for _ in range(n)]
        for j in range(k): dp[1 << j][j] = d(0, j + 1) * (M + k)
        for m in range(1, n):
            row = dp[m]
            for j in range(k):
                c = row[j]
                if c == INF or not (m >> j) & 1: continue
                for t in range(k):
                    if (m >> t) & 1: continue
                    m2, c2 = m | (1 << t), c + d(j + 1, t + 1) * (M + k - bin(m).count('1'))
                    if c2 < dp[m2][t]: dp[m2][t] = c2; par[m2][t] = j
        full = n - 1
        j = min(range(k), key=lambda j: (dp[full][j] + fin(j + 1), j))
        seq, m = [], full
        while j >= 0:
            seq.append(j + 1); pj = par[m][j]; m ^= 1 << j; j = pj
        return seq[::-1]
    def total(seq):
        t, prev = 0, 0
        for i, a in enumerate(seq): t += d(prev, a) * (M + k - i); prev = a
        return t + (d(prev, end) * M if end else 0)
    import random
    rnd = random.Random(7)
    best, best_t = None, INF
    for r in range(6):
        left, seq, prev = set(range(1, k + 1)), [], 0
        while left:
            pool = sorted(left, key=lambda b: (d(prev, b), b))
            nxt = pool[0] if r == 0 else rnd.choice(pool[:3])
            seq.append(nxt); left.discard(nxt); prev = nxt
        t, improved = total(seq), True
        while improved:
            improved = False
            for a in range(k):
                for b in range(a + 1, k + 1):
                    cand = seq[:a] + seq[a:b][::-1] + seq[b:]
                    c = total(cand)
                    if c < t: seq, t, improved = cand, c, True
            for a in range(k):
                for b in range(k):
                    if a == b: continue
                    cand = seq[:a] + seq[a + 1:]; cand.insert(b, seq[a])
                    c = total(cand)
                    if c < t: seq, t, improved = cand, c, True
        if t < best_t: best, best_t = seq, t
    return best

SIDES = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}

def _dest_of(dn, lid, place_maps, locs):
    if dn not in place_maps: return None
    l2, a2 = place_maps[dn]
    if l2 not in locs: return None
    if l2 == lid: return {'map': dn, 'loc': l2, 'to': a2 if a2 else locs[l2]['name']}
    nm, lo = locs[l2]['name'], (a2 or '').lower()
    if lo.startswith(nm.lower()): a2 = a2[len(nm):].strip()  # "Dotted Hole 1F" in Dotted Hole: just "1F"
    elif lo in nm.lower(): a2 = ''  # "Green Path" in Green Path
    return {'map': dn, 'loc': l2, 'to': nm + ('' if a2 in ('', 'Outside') else f' ({a2})')}

def exits(world, name, w, h, blocked, place_maps, locs):
    """Ways out of a map, for labels on the drawing: each door or warp (doors side by side that lead to the same map
    share one label) and each map edge you can walk or surf off. Each is {x, y, side, map, loc, to}: the map it leads
    to, that map's place, and a short name for it."""
    m, lid = world.maps[name], place_maps[name][0]
    dest = lambda dn: _dest_of(dn, lid, place_maps, locs)
    # a warp to MAP_DYNAMIC goes back where you came from: the map whose doors lead here, if only one does
    back = sorted({n for n, mm in world.maps.items() if n != name and any(world.by_const.get(e.get('dest_map')) == name for e in mm.get('warp_events') or [])})
    out, seen = [], {}
    for e in sorted(m.get('warp_events') or [], key=lambda e: (e.get('y', 0), e.get('x', 0))):
        if not isinstance(e.get('x'), int): continue
        dn = world.by_const.get(e.get('dest_map')) or (back[0] if len(back) == 1 and e.get('dest_map') == 'MAP_DYNAMIC' else None)
        d = dest(dn) if dn and dn != name else None
        if not d: continue
        x, y = min(max(e['x'], 0), w - 1), min(max(e['y'], 0), h - 1)  # (a few warps sit just past the edge you walk off)
        if any(abs(x - a) + abs(y - b) <= 1 for a, b in seen.get(dn, [])): seen[dn].append((x, y)); continue  # a double door
        seen.setdefault(dn, []).append((x, y))
        out.append({'x': x, 'y': y, 'side': 'door', **d, **_arrive_warp(world, dn, e)})
    for c in m.get('connections') or []:
        dn, side = world.by_const.get(c.get('map')), c.get('direction')
        d = dest(dn) if dn else None
        g2 = world.grid(dn) if dn in world.maps else None
        if not d or side not in SIDES or not g2: continue
        off, n2 = int(c.get('offset') or 0), (g2[0] if side in ('up', 'down') else g2[1])
        if side in ('up', 'down'):
            yy = 0 if side == 'up' else h - 1
            line = [(x, yy) for x in range(max(0, off), min(w, off + n2))]
        else:
            xx = 0 if side == 'left' else w - 1
            line = [(xx, y) for y in range(max(0, off), min(h, off + n2))]
        runs, run = [], []
        for p in line:
            if not blocked(*p): run.append(p)
            elif run: runs.append(run); run = []
        if run: runs.append(run)
        if not runs: continue
        r = max(runs, key=len)
        x, y = r[len(r) // 2]
        # you step onto the opposite edge of the next map, level with where you left (the offset shifts it)
        ax, ay = (x - off, g2[1] - 1 if side == 'up' else 0) if side in ('up', 'down') else (g2[0] - 1 if side == 'left' else 0, y - off)
        out.append({'x': x, 'y': y, 'side': side, **d, 'ax': min(max(ax, 0), g2[0] - 1), 'ay': min(max(ay, 0), g2[1] - 1)})
    return out

def _arrive_warp(world, dn, e):
    """Where a door puts you on the map it leads to: that map's warp the door points at (a door to MAP_DYNAMIC: unknown)."""
    try: w = world.maps[dn]['warp_events'][int(e.get('dest_warp_id'))]
    except (TypeError, ValueError, IndexError, KeyError): return {}
    return {'ax': w['x'], 'ay': w['y']} if isinstance(w.get('x'), int) else {}

def _dests(world, n):
    """The distinct maps a map's doors and edges lead to."""
    m = world.maps[n]
    ds = [world.by_const.get(e.get('dest_map')) for e in m.get('warp_events') or []] + [world.by_const.get(c.get('map')) for c in m.get('connections') or []]
    return sorted({d for d in ds if d and d != n})

def gate_far(world, src, dn, big=400):
    """Walking through a gatehouse (or Pokémon Center-sized building) from map src into dn: the one outdoor-sized map
    you come out in, if the way through leads to exactly one (Viridian Forest's south gate: Route 2; Route 16's two-floor
    gate; Safari Zone's entrance). Returns (far map, x, y of the door there), else None. A cave, a town, or a building
    you only go back out of from the same place returns None."""
    interior = lambda n: n in world.maps and not world.maps[n].get('connections') and (world.grid(n) or (999, 999))[0] * (world.grid(n) or (999, 999))[1] <= big
    if not interior(dn): return None
    seen, stack, far = set(), [dn], {}
    while stack:
        n = stack.pop()
        if n in seen: continue
        seen.add(n)
        for d in _dests(world, n):
            if d == src or d in seen: continue
            if interior(d): stack.append(d)
            else: far.setdefault(d, n)
    if len(far) != 1: return None
    f = next(iter(far))
    for e in sorted(world.maps[f].get('warp_events') or [], key=lambda e: (e.get('y', 0), e.get('x', 0))):
        if world.by_const.get(e.get('dest_map')) in seen and isinstance(e.get('x'), int): return f, e['x'], e['y']
    return None

def write(world, item_pos, locs, out, place_maps, trainer_pos, gift_pos=None, special_pos=None):
    """item_pos: (location id, item id) -> (map name, x, y, elevation, underfoot).
    place_maps: map name -> (location id, area name) for every map that belongs to a place in the app.
    trainer_pos: (location id, trainer id) -> (map name, [(x, y), ...]) where that trainer stands.
    gift_pos: (location id, gift id) -> (map name, [(x, y), ...]) where the person who gives it stands.
    special_pos: map name -> [{x, y, k, name, note, later?, need?}]: one-off wild battles (k 'mon') and berry trees
    (k 'berry'), drawn as plain markers with no number (nothing to tick off on the map).

    Labels: things you collect (items and the people who give you something) are numbered 1, 2, 3 and trainers lettered
    A, B, C, in walk order; each one's label and place in that order go onto the location data too (lbl, mo), so the
    lists on the place page can follow the map."""
    cls = _classes(world)
    items_on, trainers_on, gifts_on = {}, {}, {}
    for (lid, gid), (name, spots) in (gift_pos or {}).items():
        if spots: gifts_on.setdefault(name, []).append((lid, gid) + tuple(spots[0]))
    for (lid, iid), pos in item_pos.items(): items_on.setdefault(pos[0], []).append((lid, iid, pos))
    for (lid, tid), (name, spots) in trainer_pos.items():
        for x, y in spots: trainers_on.setdefault(name, []).append((lid, tid, x, y))
    obst = getattr(world, 'obstacles', {})
    zk = _zone_kinds(world)
    files = {}
    # a map you can walk into from another place is drawn even if nothing is on it, so every exit has a map to open
    # (gatehouses are not: an exit goes straight through them)
    force = set()
    for n, (l1, _) in place_maps.items():
        if n not in world.maps: continue
        for d in _dests(world, n):
            if d in place_maps and place_maps[d][0] != l1 and place_maps[d][0] in locs and not gate_far(world, n, d): force.add(d)
    def stage_num(st):
        """A thing's stage: a story stage number, or a place id (a trainer you fight when the story reaches there)."""
        if isinstance(st, (int, float)): return st
        return min((world.stage_of_map(n) or 0 for n, (l, a) in place_maps.items() if l == st), default=0) if st else 0
    walks = {}
    place_of = lambda n: place_maps.get(n, (None,))[0]
    # where the things to find and fight are (the walk takes the shorter side branches first, the one with the farthest
    # thing last)
    # (a trainer is met where they spot you: the tiles they can see, as well as beside them)
    stop_tiles = {(n, x, y): () for n, v in items_on.items() for _, _, pos in v for x, y in [pos[1:3]]}
    stop_tiles.update({(n, x, y): () for n, v in gifts_on.items() for _, _, x, y in v})
    for n, v in trainers_on.items():
        for _, _, x, y in v: stop_tiles[(n, x, y)] = [(n, tx, ty) for tx, ty in sight_tiles(world, n, x, y)]
    def place_key(name, x, y):
        lid = place_of(name)
        if lid not in walks: walks[lid] = place_walk(world, [n for n in place_maps if place_of(n) == lid], place_of, stop_tiles)
        return walks[lid](name, x, y)
    for name in sorted(place_maps):
        lid, area = place_maps[name]
        if lid not in locs or name not in world.maps: continue
        loc = locs[lid]
        names = {i['id']: i for i in loc['items']}
        tnames = {t['id']: t for t in loc.get('trainers') or []}
        gnames = {g['id']: g for g in loc.get('gifts') or []}
        gifts = [{'id': gid, 'x': x, 'y': y, 'name': gnames[gid]['name'], 'from': gnames[gid].get('from', '')}
                 for l, gid, x, y in gifts_on.get(name, []) if l == lid and gid in gnames]
        items = [{'id': iid, 'x': p[1], 'y': p[2], 'hidden': names[iid]['hidden'], 'name': names[iid]['name']}
                 for l, iid, p in sorted(items_on.get(name, []), key=lambda t: (t[2][2], t[2][1])) if l == lid and iid in names]
        seen, trainers = set(), []
        for l, tid, x, y in trainers_on.get(name, []):
            if l != lid or tid not in tnames or (x, y) in seen: continue
            seen.add((x, y))
            t = tnames[tid]
            tr = {'id': tid, 'x': x, 'y': y, 'name': f"{t.get('class', '')} {t.get('name', '')}".strip(), '_cls': t.get('class')}
            # how far they see and which way they look (sight lines on the map)
            ev = next((e for e in world.maps[name].get('object_events') or [] if e.get('x') == x and e.get('y') == y
                       and e.get('trainer_type', 'TRAINER_TYPE_NONE') not in ('TRAINER_TYPE_NONE', '0')), None)
            if ev:
                try: see = int(str(ev.get('trainer_sight_or_berry_tree_id', 0)), 0)
                except ValueError: see = 0
                if see > 0:
                    tr['see'], tr['face'] = see, facing(ev.get('movement_type'), ev.get('trainer_type'))
                    tr['rays'] = sight_rays(world, name, x, y, tr['face'], see)
            trainers.append(tr)
        special = [dict(s) for s in (special_pos or {}).get(name, [])]
        kinds = wild_kinds(loc, area)
        enc = enc_tiles(world, name, kinds) if kinds else ''
        has_wild = any(not r.startswith('0x') for r in enc.split(',') if r)
        g = world.grid(name)
        if not g: continue
        w, h, cells = g
        order = {(x, y): o for (n, x, y), o in getattr(world, 'order', {}).items() if n == name}
        ent = min(order, key=order.get) if order else None
        pz = puzzles.solve(world, name, [{'x': i['x'], 'y': i['y'], 'name': i['name']} for i in items], ent,
                         [{'x': t['x'], 'y': t['y'], 'name': t['name']} for t in trainers])
        ground = zones(world, cells, w, h, zk, dive_ok(world, name))
        # a map with nothing to find or fight is left out (Pokémon Centers, Marts, plain houses), except the outdoors
        # (and a map with a Dive spot, a bike slope or rails on it)
        if not items and not trainers and not gifts and not special and not ground and not has_wild and not pz and area != 'Outside' and name not in force: continue
        m = world.maps[name]
        spots = {(i['x'], i['y']) for i in items} | {(t['x'], t['y']) for t in trainers} | {(g['x'], g['y']) for g in gifts} | {(s['x'], s['y']) for s in special}
        objs = []
        for ev in m.get('object_events') or []:
            if not isinstance(ev.get('x'), int) or (ev['x'], ev['y']) in spots: continue
            kind = obst.get(ev.get('graphics_id'))
            if kind in ('cut', 'rock-smash', 'strength'): objs.append([ev['x'], ev['y'], kind])
            elif ev.get('trainer_type', 'TRAINER_TYPE_NONE') in ('TRAINER_TYPE_NONE', '0'): objs.append([ev['x'], ev['y'], 'wander' if puzzles.wanders(ev) else 'person'])
        # number things in the order you'd come across them walking through on a first visit (see place_walk); things you can only reach later (Cut, Surf, a later story point) come after, and the app lists
        # them in their own "come back later" group. The numbering runs across all the maps of a place (a house's
        # things come where you'd step in through its door), so it is done below, once every map is drawn.
        for group, src in ((items, names), (trainers, tnames), (gifts, gnames)):
            for t in group:
                if src[t['id']].get('later'): t['later'] = True
                t['_k'] = place_key(name, t['x'], t['y'])
                # come-back-later things: by when you can come back for them, then the walk
                t['_s'] = stage_num(src[t['id']].get('stage')) if t.get('later') else 0
        for i in items: names[i['id']]['map'] = True
        for t in trainers: tnames[t['id']]['map'] = True
        for g in gifts: gnames[g['id']]['map'] = True
        loc['mapCount'] = loc.get('mapCount', 0) + 1
        # one area of a split route (scripts/parts.py): the rest of the map is blank (' '), and the drawing shows just the
        # area's box (a tile of margin all round)
        mask = world.part_mask(name)
        view = {}
        if mask:
            x0, y0 = max(min(x for x, _ in mask) - 1, 0), max(min(y for _, y in mask) - 1, 0)
            x1, y1 = min(max(x for x, _ in mask) + 2, w), min(max(y for _, y in mask) + 2, h)
            view = {'view': [x0, y0, x1, y1]}
        files.setdefault(lid, []).append({
            'map': name, 'where': area, 'w': w, 'h': h, 'tiles': ''.join(cls(c[0], c[2]) if (mask is None or (i % w, i // w) in mask) else ' ' for i, c in enumerate(cells)),
            **view,
            'items': items, 'trainers': trainers, 'gifts': gifts, 'objects': objs, **({'puzzles': pz} if pz else {}), 'enc': enc,
            'doors': [list(d) for d in sorted({(e['x'], e['y']) for e in m.get('warp_events') or [] if isinstance(e.get('x'), int)})],
            'signs': [list(s) for s in sorted({(e['x'], e['y']) for e in m.get('bg_events') or [] if e.get('type') == 'sign' and isinstance(e.get('x'), int)})],
            'special': sorted(special, key=lambda s: (bool(s.get('later')), s['y'], s['x'])), 'ground': ground,
            'exits': exits(world, name, w, h, lambda x, y: cls(cells[y * w + x][0], cells[y * w + x][2]) == '#', place_maps, locs)})
    for lid, ms in files.items():
        # a gym leader waits at the end of their gym: after every gym trainer, on any floor of it
        gym = lambda mp: mp[:mp.index('_Gym') + 4] if '_Gym' in mp else None
        for m in ms:
            for t in m['trainers']:
                t['_ld'] = 0
                if t.get('_cls') == 'Leader' and gym(m['map']):
                    rest = [x['_k'] for m2 in ms if gym(m2['map']) == gym(m['map']) for x in m2['trainers'] if x.get('_cls') != 'Leader' and bool(x.get('later')) == bool(t.get('later'))]
                    t['_k'], t['_ld'] = max(rest + [t['_k']]), 1
        srt = lambda t: (bool(t.get('later')), t['_s'], t['_k'], t.get('_ld', 0), t['y'], t['x'])
        trainers = sorted((t for m in ms for t in m['trainers']), key=srt)
        # one letter per trainer, even one drawn on two tiles (Gina & Mia, Tate & Liza)
        n, at = 0, {}
        for t in trainers:
            if t['id'] in at: t['o'], t['lbl'] = at[t['id']]; continue
            t['o'], t['lbl'] = n, letter(n); at[t['id']] = (n, t['lbl']); n += 1
        # items and gift givers share the numbers; everything one person gives you shares that person's number
        got = sorted(((m['map'], t, t in m['gifts']) for m in ms for t in m['items'] + m['gifts']), key=lambda e: srt(e[1]) + (e[2],))
        n, at = 0, {}
        for mp, t, gift in got:
            p = (mp, t['x'], t['y']) if gift else None
            if p in at: t['o'], t['lbl'] = at[p]; continue
            t['o'], t['lbl'] = n, str(n + 1); n += 1
            if p: at[p] = (t['o'], t['lbl'])
        for m in ms:
            m['_k'] = min((t['_k'] for t in m['items'] + m['trainers'] + m['gifts']), default=(float('inf'),))
            # one walk order over everything on the map (the Next stop card follows it)
            for i, t in enumerate(sorted(m['items'] + m['gifts'] + m['trainers'], key=lambda t: srt(t) + (t in m['trainers'],))): t['w'] = i
            for kind in ('items', 'trainers', 'gifts'):
                m[kind].sort(key=lambda t: t['o'])
                for t in m[kind]:
                    t['pt'] = t['_k'][0] if t['_k'][0] != float('inf') else -1  # which stretch of the place's walk (parts reached on separate trips)
                    for f in ('_k', '_s', '_ld', '_cls'): t.pop(f, None)
    d = os.path.join(out, 'itemmaps')
    os.makedirs(d, exist_ok=True)
    for f in os.listdir(d):
        if f.endswith('.json') and f[:-5] not in files: os.remove(os.path.join(d, f))
    # an exit links to the map it leads to where that map is drawn, else to its place's page (or nowhere, inside one place)
    drawn = {m['map'] for ms in files.values() for m in ms}
    for lid, ms in files.items():
        for m in ms:
            for e in m['exits']:
                if e['map'] not in drawn:
                    # a gatehouse nobody draws: go straight through to the map on its far side, arriving at its door
                    gf = gate_far(world, m['map'], e['map'])
                    if gf and gf[0] in drawn and gf[0] in place_maps and place_maps[gf[0]][0] in locs:
                        e.update(_dest_of(gf[0], lid, place_maps, locs), ax=gf[1], ay=gf[2])
                        continue
                    e['map'] = None
                    e.pop('ax', None); e.pop('ay', None)
                    if e['loc'] == lid: e['loc'] = None
    dims = {m['map']: (m['w'], m['h']) for ms in files.values() for m in ms}
    for ms in files.values():
        for m in ms:
            for e in m['exits']:
                if e.get('ax') is not None and e['map'] in dims:  # (a few warps sit just past the edge you walk off)
                    e['ax'], e['ay'] = min(max(e['ax'], 0), dims[e['map']][0] - 1), min(max(e['ay'], 0), dims[e['map']][1] - 1)
    for lid, ms in files.items():
        for m in ms:
            # two ways to the same place (Route 2's two Viridian Forest gates) are told apart by where each puts you on the
            # map it opens: the northern or southern part of a big map, else "door 1, 2" top to bottom
            by = {}
            for e in m['exits']: by.setdefault(e['to'], []).append(e)
            for to, es in by.items():
                if len(es) < 2: continue
                dw, dh = dims.get(es[0]['map'], (0, 0))
                ok = es[0]['map'] and dw * dh >= 600 and all(e.get('ax') is not None for e in es)
                if ok:
                    ax = 'ay' if (max(e['ay'] for e in es) - min(e['ay'] for e in es)) * dw >= (max(e['ax'] for e in es) - min(e['ax'] for e in es)) * dh else 'ax'
                    order = sorted(es, key=lambda e: e[ax])
                    names = ('northern', 'southern') if ax == 'ay' else ('western', 'eastern')
                    for i, e in enumerate(order):
                        part = names[0] if i == 0 else names[1] if i == len(order) - 1 else 'middle'
                        e['to'] = f"{to} ({part} part)"
                if not ok or len({e['to'] for e in es}) < len(es):
                    for i, e in enumerate(sorted(es, key=lambda e: (e['y'], e['x'])), 1): e['to'] = f"{to} (door {i})" if e['side'] == 'door' else f"{to} ({i})"
    for lid, ms in files.items():
        # maps in the order you first step into them
        ms.sort(key=lambda x: (x.pop('_k'), x['where'] != 'Outside', x['where'], x['map']))
        # the place page lists things in walk order, the same as their numbers and letters
        src = {'items': {i['id']: i for i in locs[lid]['items']}, 'trainers': {t['id']: t for t in locs[lid].get('trainers') or []},
               'gifts': {g['id']: g for g in locs[lid].get('gifts') or []}}
        for mi, m in enumerate(ms):
            for kind in ('items', 'trainers', 'gifts'):
                for t in m[kind]:
                    dst = src[kind][t['id']]
                    if 'mo' not in dst: dst['mo'], dst['lbl'] = [0, t['o']], t['lbl']
        json.dump({'maps': ms}, open(os.path.join(d, lid + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return sum(len(v) for v in files.values())

# ---------- come-back-later areas and the route line ----------

SHORT = (('Rayquaza to calm', 'After Rayquaza'), ('Team Aqua to leave', 'After Team Aqua'), ('the Go-Goggles', 'Go-Goggles'),
         ('the Devon Scope', 'Devon Scope'), ('the Hall of Fame', 'Hall of Fame'), ('After the Hall of Fame', 'After Hall of Fame'),
         ('four badges', 'Four badges'), ('the other seven badges', 'Seven badges'), ('a cold drink', 'A cold drink'), ('the Secret Key', 'Secret Key'), ('all eight badges', 'All eight badges'))

def _short(need):
    """A few words for a label on the map: 'Surf (HM03 from ...)' -> 'Surf', 'the Mach Bike (...)' -> 'Mach Bike'.
    The full reason is always in the tooltip and under the map."""
    for pre, name in SHORT:
        if need.startswith(pre): return name
    s = need.strip()
    if s.lower().startswith('the '): s = s[4:]
    for cut in (' (', ': ', '; ', ', '):
        if cut in s: s = s.split(cut)[0]
    s = s[:1].upper() + s[1:]
    if len(s) > 26:  # cut at a word, never mid-word
        s = s[:26].rsplit(' ', 1)[0].rstrip(',;:') + '…'
    return s

def _corners(path):
    """A tile path as the points where it turns (plus its ends)."""
    if len(path) < 3: return [list(p) for p in path]
    out = [path[0]]
    for a, b, c in zip(path, path[1:], path[2:]):
        if (b[0] - a[0], b[1] - a[1]) != (c[0] - b[0], c[1] - b[1]): out.append(b)
    out.append(path[-1])
    return [list(p) for p in out]

def overlays(world, out, place_maps, zone_need, free=None, lock_need=None):
    """Adds two layers to every drawn map in data/itemmaps (run after write()):

    zones: the parts of a map you can't reach on your first visit, for the app to hatch over and label with what they
      need (Surf, Cut, Rock Smash, Strength, a story point...). From the reach walk (reach.py): each tile's earliest
      story point and why. zone_need(place, stage, why) gives the reason in words, or None when that stage still counts
      as the first visit (the same rule as the place page's "come back later" sections).
      {'t': one letter per tile ('.' first visit or never walked on, 'a' the first need, 'b' the second...),
       'n': [[short label, full reason], ...], 'l': [[x, y, need index], ...] where to put a label (one per area)}

    route: the way through on a first visit, for a dotted line: in at the entrance (where the reach walk first stands),
      along the main route to the exit that leads on in the story (the same rule as the walk order the labels follow),
      with a spur off it to each thing you collect or fight on the first visit, from where you'd turn off for it.
      [{'main': [[x, y], ...] (corners only), 'spurs': [[[x, y], ...], ...]}, ...]: one per part of the map you walk
      separately (Route 104's south half before Petalburg Woods, its north half after).

    exit locks: an exit whose far side needs more than its near side (a badge guard, Cut, Surf, a locked door) gets
      lock = [short label, what it needs, place whose story point opens it]. `free` is a second walk (reach.World) with
      every map open from the start, so each tile's stage is only what the gates and field moves ask for; lock_need(place,
      stage, (kind, what)) words it as (text, after place) or returns None when it counts as part of the first visit. The
      route line never leaves by a locked exit, and the app shows the exit as locked until progress meets the need."""
    d = os.path.join(out, 'itemmaps')
    best, order = getattr(world, 'best', {}), getattr(world, 'order', {})
    cls = _classes(world)
    nzone = nroute = 0
    elev = {}
    for f in sorted(os.listdir(d)):
        if not f.endswith('.json'): continue
        fp = os.path.join(d, f)
        data = json.load(open(fp))
        for m in data['maps']:
            name = m['map']
            if name not in place_maps or not world.grid(name): continue
            lid = place_maps[name][0]
            w, h, cells = world.grid(name)
            # --- zones
            needs, idx, zt = [], {}, ['.'] * (w * h)
            for y in range(h):
                for x in range(w):
                    b = best.get((name, x, y))
                    if not b: continue
                    txt = zone_need(lid, b[0], b[1])  # (an error here is a build error: no quiet fallback)
                    if not txt: continue
                    short, full = txt if isinstance(txt, tuple) else (_short(txt), txt)
                    if full not in idx:
                        if len(needs) >= len(ZC): raise ValueError(f'{name}: more than {len(ZC)} different needs on one map')
                        idx[full] = len(needs); needs.append([short, full])
                    zt[y * w + x] = ZC[idx[full]]
            m.pop('zones', None); m.pop('route', None)
            if needs:
                # a label in the middle of each area of three tiles or more (on its tile nearest the middle)
                seen, labels = set(), []
                for p0 in range(w * h):
                    if zt[p0] == '.' or p0 in seen: continue
                    comp, q = [p0], [p0]; seen.add(p0)
                    while q:
                        p = q.pop()
                        x, y = p % w, p // w
                        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                            p2 = ny * w + nx
                            if 0 <= nx < w and 0 <= ny < h and p2 not in seen and zt[p2] == zt[p0]: seen.add(p2); comp.append(p2); q.append(p2)
                    if len(comp) < 3: continue
                    cx, cy = sum(p % w for p in comp) / len(comp), sum(p // w for p in comp) / len(comp)
                    p = min(comp, key=lambda p: (p % w - cx) ** 2 + (p // w - cy) ** 2)
                    labels.append([p % w, p // w, idx_of(zt[p0])])
                m['zones'] = {'t': ''.join(zt), 'n': needs, 'l': labels}
                nzone += 1
            # --- exit locks
            for e in m.get('exits', []):
                e.pop('lock', None)
                if free is None or lock_need is None or e.get('ax') is None or not e.get('map'): continue
                if e['side'] in SIDES:
                    # a walk-off edge: compare the stretch of this map's edge that joins the next map with the ground it joins
                    # (the label sits on one tile, which may be water or a ledge where the rest of the edge is open)
                    g2 = world.grid(e['map'])
                    if not g2: continue
                    dw, dh = g2[0], g2[1]
                    off = (e['x'] - e['ax']) if e['side'] in ('up', 'down') else (e['y'] - e['ay'])
                    pairs = []
                    if e['side'] in ('up', 'down'):
                        pairs = [((x, 0 if e['side'] == 'up' else h - 1), (x - off, dh - 1 if e['side'] == 'up' else 0)) for x in range(w)]
                    else:
                        pairs = [((0 if e['side'] == 'left' else w - 1, y), (dw - 1 if e['side'] == 'left' else 0, y - off)) for y in range(h)]
                    sa = [free.best.get((name, *p)) for p, q in pairs if 0 <= q[0] < dw and 0 <= q[1] < dh]
                    sb = [free.best.get((e['map'], *q)) for p, q in pairs if 0 <= q[0] < dw and 0 <= q[1] < dh]
                    a = min((v for v in sa if v), key=lambda v: v[0], default=None)
                    b = min((v for v in sb if v), key=lambda v: v[0], default=None)
                else:
                    # the near side is where you stand to use a door: the tile itself or the one beside it (a locked door is itself the gated tile)
                    near = [free.best.get((name, e['x'] + dx, e['y'] + dy)) for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))]
                    a, b = min((v for v in near if v), key=lambda v: v[0], default=None), free.best.get((e['map'], e['ax'], e['ay']))
                if not a or not b or b[0] <= a[0]: continue
                t = lock_need(lid, b[0], b[1])
                if t:
                    txt = t[0] if isinstance(t, tuple) else t
                    e['lock'] = [_short(txt), txt, t[1] if isinstance(t, tuple) else None]
            # --- route line
            elev[name] = _rle([c[1] for c in cells])
            routes, missed = _route(world, name, w, h, cells, cls, zt, order, m)
            if missed: m['noroute'] = missed  # things the walk can't reach (a puzzle): no line, the page says so
            elif routes:
                # a later trip that starts at a door or map edge (not the way in you took first) says where it comes in from
                for i, r in enumerate(routes):
                    sx, sy = r['main'][0]
                    e = next((e for e in m.get('exits', []) if abs(e['x'] - sx) + abs(e['y'] - sy) <= 1), None)
                    if i and e and e.get('loc') and e['loc'] != lid: r['from'] = e['to']  # (a way in from another place; floors and rooms of this place aren't labelled)
                m['route'] = routes; nroute += 1
        json.dump(data, open(fp, 'w'), ensure_ascii=False, separators=(',', ':'))
    # tile heights for tests/route_legal.js (the walk's step rule is checked against them, separately from the solver)
    os.makedirs(os.path.join(out, 'verify'), exist_ok=True)
    json.dump(elev, open(os.path.join(out, 'verify', 'route-elev.json'), 'w'), separators=(',', ':'))
    return nzone, nroute

def _rle(vals):
    out, i = [], 0
    while i < len(vals):
        j = i
        while j < len(vals) and vals[j] == vals[i]: j += 1
        out.append(f'{vals[i]}*{j - i}'); i = j
    return ','.join(out)

ZC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
def idx_of(c):
    return ZC.index(c)

def _trace(p, dist, back):
    """The way from a start (distance 0) to p, one of the shortest, keeping straight where it can (fewer turns to draw)."""
    path, last = [p], None
    while dist[p]:
        prev = [r for r in back[p] if dist.get(r) == dist[p] - 1]
        r = min(prev, key=lambda r: (last is not None and (p[0] - r[0], p[1] - r[1]) != last, r[1], r[0]))
        last = (p[0] - r[0], p[1] - r[1])
        if abs(last[0]) + abs(last[1]) == 2: last = (last[0] // 2, last[1] // 2)  # over a ledge
        path.append(r); p = r
    return path[::-1]

def _route(world, name, w, h, cells, cls, zt, order, m):
    walk = lambda x, y: (name, x, y) in order and zt[y * w + x] == '.'
    tiles = {(x, y) for y in range(h) for x in range(w) if walk(x, y)}
    doors = {(e['x'], e['y']): e for e in world.maps[name].get('warp_events') or [] if isinstance(e.get('x'), int)}
    jumps = getattr(world, 'jump', {})
    def nb(p):
        x, y = p
        for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            q = (x + dx, y + dy)
            if q in tiles:
                if step_ok(world, cells, w, x, y, *q): yield q
            elif 0 <= q[0] < w and 0 <= q[1] < h and jumps.get(cells[q[1] * w + q[0]][2]) == {(0, 1): 'S', (0, -1): 'N', (1, 0): 'E', (-1, 0): 'W'}[(dx, dy)] and (x + 2 * dx, y + 2 * dy) in tiles:
                yield (x + 2 * dx, y + 2 * dy)  # over a ledge, its way only
    stops = [t for k in ('items', 'trainers', 'gifts') for t in m.get(k) or [] if not t.get('later')]
    here = world.stage_of_map(name) or 0
    out, done, covered, walked = [], set(), set(), set()
    for start in sorted(tiles, key=lambda p: order[(name, *p)]):
        if start in done: continue
        dist, prev, q = {start: 0}, {}, collections.deque([start])
        while q:
            p = q.popleft()
            for n2 in nb(p):
                if n2 not in dist: dist[n2], prev[n2] = dist[p] + 1, p; q.append(n2)
        done |= set(dist)
        # things an earlier trip's line already covers aren't walked again (a later entrance to the same ground, e.g. back in
        # from the next place over a ledge, comes after you've already been through here)
        mine = [t for t in stops if (t['x'], t['y'], t['id']) not in covered and any(p in dist for p in ((t['x'], t['y']), (t['x'] + 1, t['y']), (t['x'] - 1, t['y']), (t['x'], t['y'] + 1), (t['x'], t['y'] - 1)))]
        if len(dist) < 8 and not mine: continue
        covered |= {(t['x'], t['y'], t['id']) for t in mine}
        # the exit: a door or map edge that leads on (to a place later in the story if there is one, else the one
        # furthest from where you came in), not the doorway you came in by
        # an exit is a door, or a whole map edge (the route ends on the edge tile nearest the way in, not at the far end)
        groups = collections.defaultdict(list)
        for p, e in doors.items():
            dn = world.by_const.get(e.get('dest_map'))
            if p in dist and dn and dn != name: groups[('door', p, dn)].append(p)
        for c in world.maps[name].get('connections') or []:
            dn = world.by_const.get(c.get('map'))
            side = {'up': lambda p: p[1] == 0, 'down': lambda p: p[1] == h - 1, 'left': lambda p: p[0] == 0, 'right': lambda p: p[0] == w - 1}.get(c.get('direction'))
            if side and dn: groups[('edge', c.get('direction'), dn)] += [p for p in dist if side(p)]
        def shut(k):  # a locked exit isn't on a first visit's way
            for e in m.get('exits', []):
                if not e.get('lock'): continue
                if k[0] == 'door' and e['side'] == 'door' and abs(e['x'] - k[1][0]) + abs(e['y'] - k[1][1]) <= 1: return True
                if k[0] == 'edge' and e['side'] == k[1] and e.get('map') == k[2]: return True
            return False
        exits = [(min(ps, key=lambda p: (dist[p], p)), k[2]) for k, ps in groups.items() if ps and not shut(k)]
        far = [e for e in exits if dist[e[0]] > 6]
        ahead = [e for e in far if (world.stage_of_map(e[1]) or 0) > here]
        pick = max(ahead or far, key=lambda e: dist[e[0]], default=None)
        back = collections.defaultdict(list)  # the tiles you can step to each tile from
        for p in dist:
            for n2 in nb(p): back[n2].append(p)
        # one walk: in at the entrance, to each thing in its numbered/lettered order (the same walk the labels follow),
        # then out by the exit; each leg is a shortest legal way from where you stand
        def spot(t, reach):
            c = [p for p in ((t['x'], t['y']), (t['x'], t['y'] + 1), (t['x'], t['y'] - 1), (t['x'] - 1, t['y']), (t['x'] + 1, t['y'])) if p in reach]
            return min(c, key=lambda p: (reach[p], p != (t['x'], t['y']))) if c else None
        def leg(cur, pick_target):
            reach, q = {cur: 0}, collections.deque([cur])
            while q:
                p = q.popleft()
                for n2 in nb(p):
                    if n2 not in reach: reach[n2] = reach[p] + 1; q.append(n2)
            tgt = pick_target(reach)
            return _trace(tgt, reach, back) if tgt is not None else [cur]
        exit_tiles = next((ps for k, ps in groups.items() if ps and pick and min(ps, key=lambda p: (dist[p], p)) == pick[0] and k[2] == pick[1]), [])
        path, cur, left = [start], start, []
        for t in sorted(mine, key=lambda t: t.get('w', 0)):
            sp = leg(cur, lambda reach, t=t: spot(t, reach))
            if len(sp) == 1 and spot(t, {cur: 0}) is None:  # not reachable from here (a ledge behind you): a side trip below
                left.append(t); continue
            path += sp[1:]; cur = sp[-1]
        if pick:  # out by the nearest tile of the exit from where you stand
            sp = leg(cur, lambda reach: min((p for p in exit_tiles if p in reach), key=lambda p: (reach[p], p), default=None))
            # the way on stops where it joins ground an earlier trip's line already walked (you are back on a known way)
            cut = next((i for i, p in enumerate(sp) if i and p in walked), None)
            path += (sp[1:cut] if cut else sp[1:])  # ends on the tile before it, next to the known way
        # things only reachable from the way you went (not from where you stood after the one before): out and back
        tree, spurs = set(path), []
        while left:
            reach, q = {p: 0 for p in tree}, collections.deque(tree)
            while q:
                p = q.popleft()
                for n2 in nb(p):
                    if n2 not in reach: reach[n2] = reach[p] + 1; q.append(n2)
            todo = [(reach[p], p) for p in (spot(t, reach) for t in left) if p is not None and reach[p] > 0]
            if not todo: break
            sp = _trace(min(todo)[1], reach, back)
            tree |= set(sp); spurs.append(_corners(sp))
            left = [t for t in left if spot(t, {p: 0 for p in tree}) is None]
        if not mine and len(set(path) & walked) * 3 >= len(set(path)): continue  # nothing new here and mostly walked already
        walked |= tree
        out.append({'main': _corners(path), 'spurs': spurs})
    # first-visit things the walk never reaches (behind switches, gates, tides it can't solve): no line for this map
    inzone = lambda t: zt[t['y'] * w + t['x']] != '.'
    missed = sorted({t['id'] for t in stops if (t['x'], t['y'], t['id']) not in covered and not inzone(t)})
    return out, missed
