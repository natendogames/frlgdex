"""Place maps: a simple drawing of every map in a place, with its items and trainers, so the app can show exactly where
a hidden item or a trainer is.

Drawn from the game's own tile data (collision and tile behaviour), not its artwork: one letter per tile, plus markers
for doors, signs, people, trainers and items. Shared by the FireRed/LeafGreen, Emerald and Seaglass builds (same file
in each repo). Writes data/itemmaps/<location id>.json, which the app loads when you open a map, and marks each item
that has a spot with map: true.

Exits: every door and walkable map edge gets a label with where it leads (exits()), linking to that map.

Tile letters: # blocked (walls, trees, rocks, buildings), . walkable, g tall grass, w water, f waterfall, s sand,
i ice, l ledge (jump down).
"""
import collections, json, os

def _classes(world):
    names = {v: k for k, v in world.mb.items()}
    def cls(coll, beh):
        n = names.get(beh, '')
        if beh in world.waterfall: return 'f'
        if beh in world.surfable: return 'w'
        if beh in world.jump: return 'l'
        if coll: return '#'
        if 'TALL_GRASS' in n or 'LONG_GRASS' in n or n == 'MB_ASHGRASS': return 'g'
        if 'SAND' in n: return 's'
        if 'ICE' in n: return 'i'
        return '.'
    return cls

# which way a trainer looks, from their movement type: one letter per direction (u, d, l, r); turning, wandering and
# hidden trainers look every way
def facing(mt):
    mt = (mt or '').upper()
    if any(k in mt for k in ('ROTATE', 'LOOK_AROUND', 'WANDER', 'SEQUENCE', 'COPY_PLAYER', 'DISGUISE', 'BURIED', 'INVISIBLE')): return 'udlr'
    words = mt.replace('MOVEMENT_TYPE_', '').split('_')
    out = ''.join(c for w, c in (('UP', 'u'), ('DOWN', 'd'), ('LEFT', 'l'), ('RIGHT', 'r')) if w in words)
    return out or 'udlr'

# tiles where wild Pokémon can appear: land (1) or water (2), from the tile's behaviour (Emerald: grass, long grass,
# deep sand, cave floor, ash, footprints, indoor encounter tiles; any surfable water) or, in FireRed/LeafGreen, the
# encounter type stored with each tile
ENC_LAND = {'MB_TALL_GRASS', 'MB_LONG_GRASS', 'MB_UNUSED_05', 'MB_DEEP_SAND', 'MB_CAVE', 'MB_INDOOR_ENCOUNTER', 'MB_ASHGRASS', 'MB_FOOTPRINTS'}
def enc_tiles(world, name):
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
    return out

def letter(i):
    return (letter(i // 26 - 1) if i >= 26 else '') + chr(65 + i % 26)

def walk_key(world, name):
    """How a player walks a map on a first visit: in at the entrance (the first tile the reach walk stands on), along
    the main route to the exit that leads on in the story, stepping into each side branch (a dead end, or a part that
    doesn't lead to the exit) as you pass it, before carrying on. Returns a sort key for a spot (x, y): where along the
    main route you'd turn off for it, side branches before the main route at the same point, then steps from there."""
    order, best = getattr(world, 'order', {}), getattr(world, 'best', {})
    tiles = {(x, y): o for (n, x, y), o in order.items() if n == name}
    if not tiles: return lambda x, y: (float('inf'), 1, 0)
    ent = min(tiles, key=tiles.get)
    st0 = best.get((name, *ent), (0,))[0]
    region = {p for p in tiles if best.get((name, *p), (0,))[0] == st0}  # what's open on the first visit
    nb = lambda p: [(p[0] + dx, p[1] + dy) for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)) if (p[0] + dx, p[1] + dy) in region]
    def bfs(srcs):
        dist, prev, q = {p: 0 for p in srcs}, {}, collections.deque(srcs)
        while q:
            p = q.popleft()
            for n2 in nb(p):
                if n2 not in dist: dist[n2], prev[n2] = dist[p] + 1, p; q.append(n2)
        return dist, prev
    dist, prev = bfs([ent])
    # the exit: a door or map edge you can reach that leads on (to a place later in the story if there is one, else
    # the one furthest from where you came in)
    m, g = world.maps[name], world.grid(name)
    w, h = g[0], g[1]
    exits = []
    for e in m.get('warp_events') or []:
        dn = world.by_const.get(e.get('dest_map'))
        if (e.get('x'), e.get('y')) in dist and dn: exits.append(((e['x'], e['y']), dn))
    for c in m.get('connections') or []:
        dn = world.by_const.get(c.get('map'))
        side = {'up': lambda p: p[1] == 0, 'down': lambda p: p[1] == h - 1, 'left': lambda p: p[0] == 0, 'right': lambda p: p[0] == w - 1}.get(c.get('direction'))
        if side and dn: exits += [(p, dn) for p in dist if side(p)]
    here = world.stage_of_map(name) or 0
    far = [e for e in exits if dist[e[0]] > 6]  # not the doorway you came in by
    ahead = [e for e in far if (world.stage_of_map(e[1]) or 0) > here]
    pick = max(ahead or far, key=lambda e: dist[e[0]], default=None) if (ahead or far) else None
    if not pick: return lambda x, y: (min((dist[q] for q in [(x, y)] + [(x + a, y + b) for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0))] if q in dist), default=float('inf')), 1, 0)
    path, p = [], pick[0]
    while p != ent: path.append(p); p = prev[p]
    path.append(ent); path.reverse()
    on = {q: i for i, q in enumerate(path)}
    # for every tile, where along the main route you turn off for it and how far in it is
    anchor, q = {q: (i, 0) for q, i in on.items()}, collections.deque(path)
    while q:
        p = q.popleft()
        for n2 in nb(p):
            if n2 not in anchor: anchor[n2] = (anchor[p][0], anchor[p][1] + 1); q.append(n2)
    def key(x, y):
        c = [anchor[q] for q in [(x, y)] + [(x + a, y + b) for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0))] if q in anchor]
        if not c: return (float('inf'), 1, 0)
        i, d = min(c)
        return (i, 0 if d else 1, d)  # a side branch before the main route at the same point
    return key

SIDES = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}

def exits(world, name, w, h, blocked, place_maps, locs):
    """Ways out of a map, for labels on the drawing: each door or warp (doors side by side that lead to the same map
    share one label) and each map edge you can walk or surf off. Each is {x, y, side, map, loc, to}: the map it leads
    to, that map's place, and a short name for it."""
    m, lid = world.maps[name], place_maps[name][0]
    def dest(dn):
        if dn not in place_maps: return None
        l2, a2 = place_maps[dn]
        if l2 not in locs: return None
        if l2 == lid: return {'map': dn, 'loc': l2, 'to': a2 if a2 else locs[l2]['name']}
        return {'map': dn, 'loc': l2, 'to': locs[l2]['name'] + ('' if a2 in ('', 'Outside') else f' ({a2})')}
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
        out.append({'x': x, 'y': y, 'side': 'door', **d})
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
        out.append({'x': x, 'y': y, 'side': side, **d})
    return out

def write(world, item_pos, locs, out, place_maps, trainer_pos, gift_pos=None):
    """item_pos: (location id, item id) -> (map name, x, y, elevation, underfoot).
    place_maps: map name -> (location id, area name) for every map that belongs to a place in the app.
    trainer_pos: (location id, trainer id) -> (map name, [(x, y), ...]) where that trainer stands.
    gift_pos: (location id, gift id) -> (map name, [(x, y), ...]) where the person who gives it stands.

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
    files = {}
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
            tr = {'id': tid, 'x': x, 'y': y, 'name': f"{t.get('class', '')} {t.get('name', '')}".strip()}
            # how far they see and which way they look (sight lines on the map)
            ev = next((e for e in world.maps[name].get('object_events') or [] if e.get('x') == x and e.get('y') == y
                       and e.get('trainer_type', 'TRAINER_TYPE_NONE') not in ('TRAINER_TYPE_NONE', '0')), None)
            if ev:
                try: see = int(str(ev.get('trainer_sight_or_berry_tree_id', 0)), 0)
                except ValueError: see = 0
                if see > 0: tr['see'], tr['face'] = see, facing(ev.get('movement_type'))
            trainers.append(tr)
        # a map with nothing to find or fight is left out (Pokémon Centers, Marts, plain houses), except the outdoors
        if not items and not trainers and not gifts and area != 'Outside': continue
        g = world.grid(name)
        if not g: continue
        w, h, cells = g
        m = world.maps[name]
        spots = {(i['x'], i['y']) for i in items} | {(t['x'], t['y']) for t in trainers} | {(g['x'], g['y']) for g in gifts}
        objs = []
        for ev in m.get('object_events') or []:
            if not isinstance(ev.get('x'), int) or (ev['x'], ev['y']) in spots: continue
            kind = obst.get(ev.get('graphics_id'))
            if kind in ('cut', 'rock-smash', 'strength'): objs.append([ev['x'], ev['y'], kind])
            elif ev.get('trainer_type', 'TRAINER_TYPE_NONE') in ('TRAINER_TYPE_NONE', '0'): objs.append([ev['x'], ev['y'], 'person'])
        # number things in the order you'd come across them walking through on a first visit (see walk_key); things
        # you can only reach later (Cut, Surf, a later story point) come after, and the app lists them in their own
        # "come back later" group
        key = walk_key(world, name)
        for group, src in ((items, names), (trainers, tnames), (gifts, gnames)):
            for t in group:
                if src[t['id']].get('later'): t['later'] = True
        srt = lambda t: (bool(t.get('later')), key(t['x'], t['y']), t['y'], t['x'])
        trainers.sort(key=srt)
        for i, t in enumerate(trainers): t['o'], t['lbl'] = i, letter(i)
        # items and gift givers share the numbers; everything one person gives you shares that person's number
        got = sorted(items + gifts, key=lambda t: srt(t) + (t['id'] in gnames and t not in items,))
        n, at = 0, {}
        for t in got:
            p = (t['x'], t['y']) if t in gifts else None
            if p in at: t['o'], t['lbl'] = at[p]; continue
            t['o'], t['lbl'] = n, str(n + 1); n += 1
            if p: at[p] = (t['o'], t['lbl'])
        items.sort(key=lambda t: t['o']); gifts.sort(key=lambda t: t['o'])
        # one walk order over everything on the map (the Next stop button follows it)
        for i, t in enumerate(sorted(items + gifts + trainers, key=lambda t: srt(t) + (t['id'] in tnames and t in trainers,))): t['w'] = i
        for i in items: names[i['id']]['map'] = True
        for t in trainers: tnames[t['id']]['map'] = True
        for g in gifts: gnames[g['id']]['map'] = True
        loc['mapCount'] = loc.get('mapCount', 0) + 1
        files.setdefault(lid, []).append({
            'map': name, 'where': area, 'w': w, 'h': h, 'tiles': ''.join(cls(c[0], c[2]) for c in cells),
            'items': items, 'trainers': trainers, 'gifts': gifts, 'objects': objs, 'enc': enc_tiles(world, name),
            'doors': [list(d) for d in sorted({(e['x'], e['y']) for e in m.get('warp_events') or [] if isinstance(e.get('x'), int)})],
            'signs': [list(s) for s in sorted({(e['x'], e['y']) for e in m.get('bg_events') or [] if e.get('type') == 'sign' and isinstance(e.get('x'), int)})],
            'exits': exits(world, name, w, h, lambda x, y: cls(cells[y * w + x][0], cells[y * w + x][2]) == '#', place_maps, locs)})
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
                    e['map'] = None
                    if e['loc'] == lid: e['loc'] = None
    for lid, ms in files.items():
        ms.sort(key=lambda x: (x['where'] != 'Outside', x['where'], x['map']))
        # the place page lists things in map order: which map (as the map page shows them), then the label order
        src = {'items': {i['id']: i for i in locs[lid]['items']}, 'trainers': {t['id']: t for t in locs[lid].get('trainers') or []},
               'gifts': {g['id']: g for g in locs[lid].get('gifts') or []}}
        for mi, m in enumerate(ms):
            for kind in ('items', 'trainers', 'gifts'):
                for t in m[kind]:
                    dst = src[kind][t['id']]
                    if 'mo' not in dst: dst['mo'], dst['lbl'] = [mi, t['o']], t['lbl']
        json.dump({'maps': ms}, open(os.path.join(d, lid + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return sum(len(v) for v in files.values())
