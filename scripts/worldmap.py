"""World map: every outdoor map joined into one drawing of the whole region, laid out by the game's own map
connections (the edge you walk off on one map and where it lines up on the next).

Shared by the FireRed/LeafGreen, Emerald and Seaglass builds (same file in each repo). Writes data/worldmap.json:

  {"regions": [{"name", "w", "h", "maps": [{"map", "loc", "open", "x", "y", "w", "h", "tiles"}], "pins": [...]}]}

Every outdoor map (map type route, town, city or ocean route) joined to another by a connection is laid out, whether
or not it has a drawn place map. A map that is the target of another map's connection beats an unconnected twin of
the same place (FireRed's SaffronCity_Connection is the one Routes 7 and 8 meet, not the padded SaffronCity). x, y are
the map's top-left tile in the region; tiles use the same letters as the place maps (scripts/mapdraw.py). "open" is the
drawn place map that tapping the map opens (itself, or the place's outdoor map), or null.
"""
import collections, json, os, re
import mapdraw

STEP = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}

OUTDOOR = ('MAP_TYPE_ROUTE', 'MAP_TYPE_TOWN', 'MAP_TYPE_CITY', 'MAP_TYPE_OCEAN_ROUTE')

def outdoor(world, place_maps, locs):
    """The maps to join: outdoor ones of places in the app; of two maps for one place, the one connections lead to."""
    cand = [n for n, (lid, area) in place_maps.items() if lid in locs and n in world.maps and world.grid(n)
            and (world.maps[n].get('map_type') in OUTDOOR or area == 'Outside')]
    target = {world.by_const.get(c.get('map')) for n in cand for c in world.maps[n].get('connections') or []}
    by = collections.defaultdict(list)
    for n in cand: by[place_maps[n][0]].append(n)
    keep = []
    for lid, ns in by.items():
        hit = [n for n in ns if n in target]
        keep += hit or ns
    return sorted(keep)

def _base(n): return n.split('__')[0]

def layout(world, names):
    """Groups of maps joined by connections, each map placed at (x, y). Returns [{name: (x, y)}], biggest first. A route
    split into areas (scripts/parts.py) is laid out as the one map it came from: its areas share the map's box."""
    parts_of = collections.defaultdict(list)
    for n in sorted(world.maps):
        if _base(n) in {_base(x) for x in names}: parts_of[_base(n)].append(n)
    names = {_base(n) for n in names}
    grid = world.grid_full
    # connections are written on both maps, but not always both ways: join them either way round
    OPP = {'up': 'down', 'down': 'up', 'left': 'right', 'right': 'left'}
    decl = {}  # (map, side) -> (neighbour, offset) as that map declares it
    for n in sorted(names):
        for pn in parts_of[n]:
            for c in world.maps[pn].get('connections') or []:
                d, m2 = c.get('direction'), world.by_const.get(c.get('map'))
                m2 = m2 and _base(m2)
                if d in STEP and m2 in names and grid(n) and grid(m2): decl[n, d] = (m2, int(c.get('offset') or 0))
    adj = collections.defaultdict(list)
    for (n, d), (m2, off) in decl.items():
        back = decl.get((m2, OPP[d]))
        # two maps that disagree about their offset: Route 6 says 0 to SaffronCity_Connection, but that map and Vermilion
        # both say 12, so the _Connection map's own offset is right and the odd neighbour's is dropped
        if back and back[0] == n and back[1] != -off and m2.endswith('_Connection') and not n.endswith('_Connection'): continue
        adj[n].append((d, off, m2))
        if not (back and back[0] == n and back[1] == -off): adj[m2].append((OPP[d], -off, n))
    links = lambda n: adj[n]
    layout.accepted = {(n, d, m2, off) for n in adj for d, off, m2 in adj[n]}
    # The game's connections around a loop don't always close exactly (a map resized without its neighbours), so the
    # layout depends on which edge of a loop is followed last. Try many orders and keep the one with the least
    # overlap and the fewest edges that miss.
    size = {n: grid(n)[:2] for n in names if grid(n)}
    def place(start, rnd):
        pos, q = {start: (0, 0)}, collections.deque([start])
        while q:
            n = q.popleft()
            x, y = pos[n]
            w, h = size[n]
            nb = list(links(n))
            if rnd: rnd.shuffle(nb)
            for d, off, m2 in nb:
                w2, h2 = size[m2]
                p = {'up': (x + off, y - h2), 'down': (x + off, y + h), 'left': (x - w2, y + off), 'right': (x + w, y + off)}[d]
                if m2 not in pos: pos[m2] = p; q.append(m2)
        return pos
    def cost(pos):
        over, miss, ns = 0, 0, sorted(pos)
        for i, n in enumerate(ns):
            (x, y), (w, h) = pos[n], size[n]
            for m in ns[i + 1:]:
                (x2, y2), (w2, h2) = pos[m], size[m]
                over += max(0, min(x + w, x2 + w2) - max(x, x2)) * max(0, min(y + h, y2 + h2) - max(y, y2))
        for n in pos:
            for d, off, m2 in links(n):
                w, h = size[n]; w2, h2 = size[m2]
                want = {'up': (pos[n][0] + off, pos[n][1] - h2), 'down': (pos[n][0] + off, pos[n][1] + h), 'left': (pos[n][0] - w2, pos[n][1] + off), 'right': (pos[n][0] + w, pos[n][1] + off)}[d]
                miss += abs(pos[m2][0] - want[0]) + abs(pos[m2][1] - want[1])  # how far off, in tiles
        return over + 60 * miss
    import random
    done, groups = set(), []
    for start in sorted(names):
        if start in done or not grid(start): continue
        pos = place(start, None)
        done |= set(pos)
        if len(pos) > 1:
            best, bc = pos, cost(pos)
            if bc:
                members = sorted(pos)
                for i in range(1500):
                    rnd = random.Random(i)
                    cand = place(rnd.choice(members), rnd)
                    c = cost(cand)
                    if c < bc: best, bc = cand, c
            groups.append(best)
    groups.sort(key=lambda g: -len(g))
    return groups, [n for n in sorted(names) if not any(n in g for g in groups)]

def _fit(pairs):
    """Least-squares a, b with t = a * c + b over (c, t) pairs."""
    n = len(pairs)
    mc = sum(c for c, t in pairs) / n; mt = sum(t for c, t in pairs) / n
    v = sum((c - mc) ** 2 for c, t in pairs)
    a = sum((c - mc) * (t - mt) for c, t in pairs) / v if v else 1
    return a, mt - a * mc

PIN_GAP = 3  # pins are at least this many tiles apart (Chebyshev), so each can be tapped

def settle(pins, maps, W, H):
    """Spread the pins out: none within PIN_GAP tiles of another, and a pin placed from the town map sits on walkable
    ground of a drawn map (the nearest) rather than on water, a wall or blank space."""
    ground = {}
    for m in maps:
        for i, c in enumerate(m['tiles']): ground[(m['x'] + i % m['w'], m['y'] + i // m['w'])] = c
    walk = lambda x, y: ground.get((x, y)) in ('.', 'g', 's', 'i')
    def rings(x0, y0, rmax):
        yield x0, y0
        for r in range(1, rmax + 1):
            for dx in range(-r, r + 1):
                for dy in range(-r, r + 1):
                    if max(abs(dx), abs(dy)) == r: yield x0 + dx, y0 + dy
    placed = []
    for p in sorted(pins, key=lambda p: p['by'] != 'door'):  # doors keep their spot first
        free = lambda x, y: 0 <= x < W and 0 <= y < H and all(max(abs(x - a), abs(y - b)) >= PIN_GAP for a, b in placed)
        best = None
        for x, y in rings(p['x'], p['y'], 60):
            if free(x, y) and (p['by'] == 'door' or walk(x, y)): best = (x, y); break
        if not best:  # no ground nearby (a far island): the nearest tile of the drawing, then anywhere free
            best = next(((x, y) for x, y in rings(p['x'], p['y'], 120) if free(x, y) and (x, y) in ground), None) \
                or next(((x, y) for x, y in rings(p['x'], p['y'], 120) if free(x, y)), (p['x'], p['y']))
        p['x'], p['y'] = best; placed.append(best)

def write(world, place_maps, locs, out, region_map=None):
    """place_maps: map name -> (location id, area name). Outdoor maps of places in the app are joined (see outdoor()).
    region_map: the town map grid (data/region-map.json: region name -> [[x, y, location id, layer]]). Each joined group
    takes the name of the town map region most of its places are on, and a place that isn't joined in (a cave, a town
    reached only by diving such as Sootopolis) gets a pin: on the door that leads to it, or else where its town map
    square falls on the joined map."""
    cls = mapdraw._classes(world)
    region_map = region_map or {}
    drawn = collections.defaultdict(dict)  # place -> {map name: area} for the place maps mapdraw wrote
    for lid in {l for l, a in place_maps.values()}:
        f = os.path.join(out, 'itemmaps', lid + '.json')
        if os.path.exists(f):
            for m in json.load(open(f))['maps']: drawn[lid][m['map']] = m['where']
    def open_map(n, lid):
        if n in drawn[lid]: return n
        return next((m for m, a in drawn[lid].items() if a == 'Outside'), None)
    # each joined group is named for the town map region most of its places are on (numbers dropped: "Sevii Islands 1–3"
    # and "4–5" are one); groups with the same name (the islands, which aren't connected by land) go side by side
    groups, alone = layout(world, outdoor(world, place_maps, locs))
    def build(groups):
        named = collections.OrderedDict()
        for pos in groups:
            x0 = min(x for x, y in pos.values()); y0 = min(y for x, y in pos.values())
            maps = []
            for b, (x, y) in sorted(pos.items(), key=lambda t: (t[1][1], t[1][0])):
                # a split route is one box with an entry per area; each area's tiles are its own and the rest blank
                for n in sorted(k for k in place_maps if _base(k) == b and k in world.maps and place_maps[k][0] in locs):
                    w, h, cells = world.grid(n)
                    mask = world.part_mask(n)
                    ent = {'map': n, 'loc': place_maps[n][0], 'open': open_map(n, place_maps[n][0]), 'x': x - x0, 'y': y - y0, 'w': w, 'h': h,
                           'tiles': ''.join(cls(c[0], c[2]) if (mask is None or (i % w, i // w) in mask) else ' ' for i, c in enumerate(cells))}
                    if mask: ent['own'] = [min(a for a, _ in mask), min(c for _, c in mask), max(a for a, _ in mask) + 1, max(c for _, c in mask) + 1]
                    maps.append(ent)
            here = {m['loc'] for m in maps}
            votes = collections.Counter(re.sub(r'[\s\d–-]+$', '', r) for r, cells in region_map.items() for c in cells if c[2] in here)
            rname = votes.most_common(1)[0][0] if votes else None
            if not rname:
                big = collections.Counter()
                for m in maps: big[m['loc']] += m['w'] * m['h']
                rname = locs[big.most_common(1)[0][0]]['name']
            named.setdefault(rname, []).append(maps)
        regions = []
        for rname, parts in named.items():
            # one town map (Hoenn, Kanto) is one land: a separate joined group (the Safari Zone, the Battle Frontier) stays
            # a pin on the main map. Island groups (the Sevii Islands: three town maps) sit side by side.
            if len([r for r in region_map if re.sub(r'[\s\d–-]+$', '', r) == rname]) <= 1: parts = parts[:1]
            maps, ox = [], 0
            for part in parts:
                for m in part: m['x'] += ox
                maps += part; ox = max(m['x'] + m['w'] for m in part) + 12
            W = max(m['x'] + m['w'] for m in maps); H = max(m['y'] + m['h'] for m in maps)
            here = {m['loc'] for m in maps}
            # pins: the doors on these maps that lead into another place
            pins = []
            for m in maps:
                for e in sorted(world.maps[m['map']].get('warp_events') or [], key=lambda e: (e.get('y', 0), e.get('x', 0))):
                    dn = world.by_const.get(e.get('dest_map'))
                    if not isinstance(e.get('x'), int) or dn not in place_maps: continue
                    l2 = place_maps[dn][0]
                    if l2 in here or l2 not in locs: continue
                    x, y = m['x'] + e['x'], m['y'] + e['y']
                    if any(p['loc'] == l2 and p['on'] == m['map'] for p in pins): continue  # one pin per place on a map
                    pins.append({'loc': l2, 'x': x, 'y': y, 'by': 'door', 'on': m['map']})
            for p in pins: del p['on']
            # places with neither: by their town map square, scaled onto this map from the places that are on both
            cells = [c for r, cs in region_map.items() if re.sub(r'[\s\d–-]+$', '', r) == rname for c in cs]
            sq = collections.defaultdict(list)
            for c in cells: sq[c[2]].append(c[:2])
            rect = collections.defaultdict(list)
            for m in maps: rect[m['loc']].append(m)
            px, py = [], []
            for l, ms in rect.items():
                if l not in sq: continue
                cx = sum(c[0] for c in sq[l]) / len(sq[l]) + .5; cy = sum(c[1] for c in sq[l]) / len(sq[l]) + .5
                tx = sum(m['x'] + m['w'] / 2 for m in ms) / len(ms); ty = sum(m['y'] + m['h'] / 2 for m in ms) / len(ms)
                px.append((cx, tx)); py.append((cy, ty))
            if len(px) >= 3 and len([r for r in region_map if re.sub(r'[\s\d–-]+$', '', r) == rname]) == 1:  # (a merged group has several town maps with clashing squares)
                (ax, bx), (ay, by) = _fit(px), _fit(py)
                pinned = {p['loc'] for p in pins}
                for l in sorted(sq):
                    if l in here or l in pinned or l not in locs: continue
                    cx = sum(c[0] for c in sq[l]) / len(sq[l]) + .5; cy = sum(c[1] for c in sq[l]) / len(sq[l]) + .5
                    x, y = round(ax * cx + bx), round(ay * cy + by)
                    x, y = min(max(x, 0), W - 1), min(max(y, 0), H - 1)
                    pins.append({'loc': l, 'x': x, 'y': y, 'by': 'town map'})
            settle(pins, maps, W, H)
            # every connection between two of these maps, for the tests: [map, side, neighbour, offset]
            on = {m['map'] for m in maps}
            edges = sorted([n, d, m2, off] for n, d, m2, off in layout.accepted if n in on and m2 in on)
            regions.append({'name': rname, 'w': W, 'h': H, 'maps': maps, 'pins': pins, 'edges': edges})
        return regions
    regions = build(groups)
    # a town no connection joins (FireRed's Four Island) that has no pin either gets its map set beside the others
    seen = {m['loc'] for r in regions for m in r['maps']} | {p['loc'] for r in regions for p in r['pins']}
    extra = [n for n in alone if place_maps[n][0] not in seen and world.maps[n].get('map_type') in ('MAP_TYPE_TOWN', 'MAP_TYPE_CITY')]
    if extra: regions = build(groups + [{n: (0, 0)} for n in extra])
    json.dump({'regions': regions}, open(os.path.join(out, 'worldmap.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return [(r['name'], len(r['maps']), len(r['pins']), r['w'], r['h']) for r in regions]
