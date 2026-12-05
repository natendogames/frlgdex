"""World map: every outdoor map joined into one drawing of the whole region, laid out by the game's own map
connections (the edge you walk off on one map and where it lines up on the next).

Shared by the FireRed/LeafGreen, Emerald and Seaglass builds (same file in each repo). Writes data/worldmap.json:

  {"regions": [{"name", "w", "h", "maps": [{"map", "loc", "x", "y", "w", "h", "tiles"}]}]}

Each region is one group of maps joined by connections (Hoenn; Kanto and the Sevii Islands groups). x, y are the map's
top-left tile in the region; tiles use the same letters as the place maps (scripts/mapdraw.py). A map whose place has a
drawn place map ("Outside" maps) links to it in the app.
"""
import collections, json, os
import mapdraw

STEP = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}

def layout(world, names):
    """Groups of maps joined by connections, each map placed at (x, y). Returns [{name: (x, y)}], biggest first."""
    names = set(names)
    # connections are written on both maps, but not always both ways: join them either way round
    OPP = {'up': 'down', 'down': 'up', 'left': 'right', 'right': 'left'}
    adj = collections.defaultdict(list)
    for n in sorted(names):
        for c in world.maps[n].get('connections') or []:
            d, m2 = c.get('direction'), world.by_const.get(c.get('map'))
            if d in STEP and m2 in names and world.grid(n) and world.grid(m2):
                off = int(c.get('offset') or 0)
                adj[n].append((d, off, m2)); adj[m2].append((OPP[d], -off, n))
    links = lambda n: adj[n]
    done, groups = set(), []
    for start in sorted(names):
        if start in done or not world.grid(start): continue
        pos, q = {start: (0, 0)}, collections.deque([start])
        while q:
            n = q.popleft()
            x, y = pos[n]
            w, h = world.grid(n)[:2]
            for d, off, m2 in links(n):
                w2, h2 = world.grid(m2)[:2]
                p = {'up': (x + off, y - h2), 'down': (x + off, y + h), 'left': (x - w2, y + off), 'right': (x + w, y + off)}[d]
                if m2 not in pos: pos[m2] = p; q.append(m2)
        done |= set(pos)
        if len(pos) > 1: groups.append(pos)
    groups.sort(key=lambda g: -len(g))
    return groups

def _fit(pairs):
    """Least-squares a, b with t = a * c + b over (c, t) pairs."""
    n = len(pairs)
    mc = sum(c for c, t in pairs) / n; mt = sum(t for c, t in pairs) / n
    v = sum((c - mc) ** 2 for c, t in pairs)
    a = sum((c - mc) * (t - mt) for c, t in pairs) / v if v else 1
    return a, mt - a * mc

def write(world, place_maps, locs, out, region_map=None):
    """place_maps: map name -> (location id, area name). Only "Outside" maps of places in the app are joined.
    region_map: the town map grid (data/region-map.json: region name -> [[x, y, location id, layer]]). Each joined group
    takes the name of the town map region most of its places are on, and a place that isn't joined in (a cave, a town
    reached only by diving such as Sootopolis) gets a pin: on the door that leads to it, or else where its town map
    square falls on the joined map."""
    cls = mapdraw._classes(world)
    region_map = region_map or {}
    outside = [n for n, (lid, area) in place_maps.items() if area == 'Outside' and lid in locs and n in world.maps]
    regions = []
    for gi, pos in enumerate(layout(world, outside)):
        x0 = min(x for x, y in pos.values()); y0 = min(y for x, y in pos.values())
        maps = []
        for n, (x, y) in sorted(pos.items(), key=lambda t: (t[1][1], t[1][0])):
            w, h, cells = world.grid(n)
            maps.append({'map': n, 'loc': place_maps[n][0], 'x': x - x0, 'y': y - y0, 'w': w, 'h': h,
                         'tiles': ''.join(cls(c[0], c[2]) for c in cells)})
        W = max(m['x'] + m['w'] for m in maps); H = max(m['y'] + m['h'] for m in maps)
        here = {m['loc'] for m in maps}
        votes = collections.Counter(r for r, cells in region_map.items() for c in cells if c[2] in here)
        rname = votes.most_common(1)[0][0] if votes else None
        if not rname or any(r['name'] == rname for r in regions):
            big = collections.Counter()
            for m in maps: big[m['loc']] += m['w'] * m['h']
            rname = locs[big.most_common(1)[0][0]]['name']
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
        cells = region_map.get(rname) or []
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
        if len(px) >= 3:
            (ax, bx), (ay, by) = _fit(px), _fit(py)
            pinned = {p['loc'] for p in pins}
            for l in sorted(sq):
                if l in here or l in pinned or l not in locs: continue
                cx = sum(c[0] for c in sq[l]) / len(sq[l]) + .5; cy = sum(c[1] for c in sq[l]) / len(sq[l]) + .5
                x, y = round(ax * cx + bx), round(ay * cy + by)
                if 0 <= x < W and 0 <= y < H: pins.append({'loc': l, 'x': x, 'y': y, 'by': 'town map'})
        regions.append({'name': rname, 'w': W, 'h': H, 'maps': maps, 'pins': pins})
    json.dump({'regions': regions}, open(os.path.join(out, 'worldmap.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return [(r['name'], len(r['maps']), len(r['pins']), r['w'], r['h']) for r in regions]
