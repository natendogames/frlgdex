"""Split a route map whose areas are only joined through other maps into separate maps (one place page and one drawn map each).

Shared by the FireRed/LeafGreen, Emerald and Seaglass builds (same file in each repo).

Route 2 is one decomp map, but its north half and south half only meet again inside Viridian Forest, and Route 104's
halves meet inside Petalburg Woods. Walking the world, those are separate places, so each area becomes its own pseudo-map:

  Route2           the part you reach first (keeps the id, the place and the saved progress keys)
  Route2__North    the other part: its own place ("Route 2 (North)"), its own page and drawn map

A pseudo-map is the original map with the other areas walled off (reach.PART_MASKS), its own events, warps (re-numbered) and
connections, and its own copy of the script file holding only the scripts its events can reach. Doors and edges of other
maps that led into the original now lead into the area they land on.
"""
import collections, os, re, tempfile
import reach

PART_NAMES = set()  # every area's map name (set by apply)
ROUTE = re.compile(r'^Route\d+$')
MIN_TILES, MIN_THINGS = 60, 2
OPP = {'up': 'down', 'down': 'up', 'left': 'right', 'right': 'left'}

def _dirs(n): return {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0)}[n]

def _open_tiles(world, name, cls, obstacles):
    g = world.grid(name)
    if not g: return None
    w, h, cells = g
    op = [cls(c[0], c[2]) != '#' for c in cells]
    for o in world.maps[name].get('object_events') or []:
        if world.obstacles.get(o.get('graphics_id')) and isinstance(o.get('x'), int) and 0 <= o['x'] < w and 0 <= o['y'] < h: op[o['y'] * w + o['x']] = True
    return w, h, op

def _components(w, h, op):
    comp, sizes = [-1] * (w * h), []
    for i in range(w * h):
        if not op[i] or comp[i] >= 0: continue
        cid, st, n = len(sizes), [i], 0
        comp[i] = cid
        while st:
            c = st.pop(); n += 1
            x, y = c % w, c // w
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    k = ny * w + nx
                    if op[k] and comp[k] < 0: comp[k] = cid; st.append(k)
        sizes.append(n)
    return comp, sizes

def find(world, cls, rank):
    """{map name: [part, ...]} for every route whose open ground falls into two or more separate areas, each with at
    least MIN_TILES tiles and MIN_THINGS doors, trainers, item balls or hidden items. A part is {tiles: set of (x, y), tag}. Smaller
    pockets (a few tiles behind trees) join the nearest big area. rank(map name) orders places in the story: the part
    that leads to the earliest place keeps the original map and place."""
    out = {}
    for name in sorted(world.maps):
        if not ROUTE.match(name): continue
        t = _open_tiles(world, name, cls, None)
        if not t: continue
        w, h, op = t
        comp, sizes = _components(w, h, op)
        m = world.maps[name]
        things = collections.Counter()
        def add(x, y):
            if isinstance(x, int) and 0 <= x < w and 0 <= y < h and comp[y * w + x] >= 0: things[comp[y * w + x]] += 1
        for e in m.get('warp_events') or []: add(e.get('x'), e.get('y'))
        for e in m.get('object_events') or []:  # trainers and item balls, not the people who only talk
            if str(e.get('trainer_type') or 'TRAINER_TYPE_NONE') != 'TRAINER_TYPE_NONE' or 'ITEM_BALL' in str(e.get('graphics_id')) or 'ItemBall' in str(e.get('script')): add(e.get('x'), e.get('y'))
        for e in m.get('bg_events') or []:
            if e.get('type') == 'hidden_item': add(e.get('x'), e.get('y'))
        big = [c for c in range(len(sizes)) if sizes[c] >= MIN_TILES and things[c] >= MIN_THINGS]
        if len(big) < 2: continue
        tiles = {c: set() for c in big}
        for i in range(w * h):
            if comp[i] >= 0 and comp[i] in tiles: tiles[comp[i]].add((i % w, i // w))
        # small pockets and tiles of dropped areas join the nearest big area (so every open tile belongs to a part)
        for i in range(w * h):
            if comp[i] >= 0 and comp[i] not in tiles:
                x, y = i % w, i // w
                best = min(big, key=lambda c: min(abs(x - a) + abs(y - b) for a, b in tiles[c]))
                tiles[best].add((x, y))
        parts = [{'tiles': tiles[c]} for c in big]
        _tag(parts, w, h)
        out[name] = parts
    return out

def _tag(parts, w, h):
    """Name each part by where it sits along the map's long side: North/South or West/East (Middle between)."""
    cs = [(sum(x for x, _ in p['tiles']) / len(p['tiles']), sum(y for _, y in p['tiles']) / len(p['tiles'])) for p in parts]
    vert = (max(c[1] for c in cs) - min(c[1] for c in cs)) >= (max(c[0] for c in cs) - min(c[0] for c in cs))
    order = sorted(range(len(parts)), key=lambda i: cs[i][1 if vert else 0])
    names = ('North', 'South') if vert else ('West', 'East')
    for r, i in enumerate(order):
        parts[i]['tag'] = names[0] if r == 0 else names[1] if r == len(order) - 1 else ('Middle' if len(order) == 3 else f'Middle {r}')

def _owner(parts, x, y):
    """Which part an event at (x, y) belongs to: the one with a tile there, else the nearest."""
    best, bd = 0, 10 ** 9
    for i, p in enumerate(parts):
        if (x, y) in p['tiles']: return i
        d = min(abs(x - a) + abs(y - b) for a, b in p['tiles'])
        if d < bd: best, bd = i, d
    return best

def _blocks(text):
    """scripts.inc split at its labels: [(label or None, text)]."""
    out, cur, lab = [], [], None
    for line in text.split('\n'):
        m = re.match(r'(\w+)::?', line)
        if m and not line.startswith((' ', '\t')):
            out.append((lab, '\n'.join(cur))); cur, lab = [], m.group(1)
        cur.append(line)
    out.append((lab, '\n'.join(cur)))
    return out

def _scripts_for(text, labels_by_part, n_parts):
    """The script text each part needs: every label block its events reach (through goto/call/msgbox/text references), the
    map's own scripts and anything no event reaches going to part 0. Returns [text for each part]."""
    blocks = _blocks(text)
    names = {l for l, _ in blocks if l}
    body = {l: t for l, t in blocks if l}
    def closure(seed):
        seen, st = set(), [s for s in seed if s in body]
        while st:
            l = st.pop()
            if l in seen: continue
            seen.add(l)
            for tok in re.findall(r'\b\w+\b', body[l].split('\n', 1)[1] if '\n' in body[l] else ''):
                if tok in names and tok not in seen: st.append(tok)
        return seen
    mine = [closure(s) for s in labels_by_part]
    reached = set().union(*mine)
    # the map's own script table (MAP_SCRIPT_*) and labels no event reaches stay with part 0
    own = [l for l in names if l.endswith('_MapScripts')]
    mine[0] |= closure(own) | (names - reached)
    return [''.join(t + '\n' for l, t in blocks if l is None or l in mine[i]) for i in range(n_parts)]

def apply(world, maps, src, found, sections, secname, rank_of_map):
    """Replace each split map in `maps` with its parts. `sections`: map name -> region_map_section (a new section is
    added for every part but the first: MAPSEC_ROUTE_2 -> MAPSEC_ROUTE_2_NORTH); secname: section -> display name
    (updated in place for the new sections and the first part). Returns {original name: [pseudo map names]}."""
    made = {}
    masks = reach.PART_MASKS
    PART_NAMES.clear()
    for name, parts in found.items():
        m = maps[name]
        w, h = world.grid(name)[:2]
        # the part that leads to the earliest place keeps the original map
        def lead(i):
            p = parts[i]
            ranks = []
            for e in m.get('warp_events') or []:
                if isinstance(e.get('x'), int) and _owner(parts, e['x'], e['y']) == i:
                    dn = world.by_const.get(e.get('dest_map'))
                    if dn and dn != name: ranks.append(rank_of_map(dn))
            for c in m.get('connections') or []:
                if _edge_hits(p, c, w, h, world):
                    dn = world.by_const.get(c.get('map'))
                    if dn and dn != name: ranks.append(rank_of_map(dn))
            return min([r for r in ranks if r is not None], default=10 ** 6)
        keys = [lead(i) for i in range(len(parts))]
        parts[:] = [parts[i] for i in sorted(range(len(parts)), key=lambda i: keys[i])]
        sec = m['region_map_section']
        base_name = secname.get(sec) or name
        names = []
        for i, p in enumerate(parts):
            nm = name if i == 0 else f'{name}__{p["tag"]}'
            names.append(nm)
        ow = lambda x, y: _owner(parts, x, y)
        # events per part; warps get new numbers
        newidx = {}  # old warp index -> (part, new index)
        # doors close together into one building belong to one area
        wown = {}
        for j, e in enumerate(m.get('warp_events') or []):
            if not isinstance(e.get('x'), int): continue
            twin = next((k for k in wown if m['warp_events'][k].get('dest_map') == e.get('dest_map') and e.get('dest_map') != 'MAP_DYNAMIC' and abs(m['warp_events'][k]['x'] - e['x']) + abs(m['warp_events'][k]['y'] - e['y']) <= 6), None)
            wown[j] = wown[twin] if twin is not None else ow(e['x'], e['y'])
        pm = []
        for i, p in enumerate(parts):
            c = dict(m)
            c['name'] = names[i]
            c['id'] = m['id'] if i == 0 else f"{m['id']}__{p['tag'].upper().replace(' ', '_')}"
            if i: c['region_map_section'] = f"{sec}_{p['tag'].upper().replace(' ', '_')}"
            for k in ('object_events', 'bg_events', 'coord_events'):
                c[k] = [e for e in m.get(k) or [] if not isinstance(e.get('x'), int) or ow(e['x'], e['y']) == i]
            ws = []
            for j, e in enumerate(m.get('warp_events') or []):
                if isinstance(e.get('x'), int) and wown[j] == i: newidx[j] = (i, len(ws)); ws.append(dict(e))
            c['warp_events'] = ws
            c['connections'] = [dict(cn) for cn in m.get('connections') or [] if _edge_hits(p, cn, w, h, world)]
            c['_part'] = {'of': name, 'tag': p['tag']}
            pm.append(c)
        for i, p in enumerate(parts):
            masks[names[i]] = frozenset(p['tiles'])
        # the other maps' doors and edges into this map now lead into the part they land on
        for on, om in maps.items():
            if on == name or on in names: continue
            for e in om.get('warp_events') or []:
                if e.get('dest_map') == m['id']:
                    try: i, j = newidx[int(e['dest_warp_id'])]
                    except (KeyError, ValueError, TypeError): continue
                    e['dest_map'], e['dest_warp_id'] = pm[i]['id'], j
            for cn in om.get('connections') or []:
                if cn.get('map') == m['id'] and cn.get('direction') in OPP:
                    i = _land_part(parts, om, cn, w, h, world)
                    cn['map'] = pm[i]['id']
        # in-map warps (dest the map itself) between its own parts
        for i, c in enumerate(pm):
            for e in c['warp_events']:
                if e.get('dest_map') == m['id']:
                    try: a, b = newidx[int(e['dest_warp_id'])]
                    except (KeyError, ValueError, TypeError): continue
                    e['dest_map'], e['dest_warp_id'] = pm[a]['id'], b
        # scripts: each part keeps only what its events reach
        sf = os.path.join(m['_dir'], 'scripts.inc')
        if os.path.exists(sf):
            text = open(sf, encoding='utf-8').read()
            labs = []
            for c in pm:
                s = set()
                for k in ('object_events', 'bg_events', 'coord_events'):
                    for e in c.get(k) or []:
                        if e.get('script'): s.add(e['script'])
                labs.append(s)
            for c, t in zip(pm, _scripts_for(text, labs, len(pm))):
                d = tempfile.mkdtemp(prefix=f"part-{c['name']}-")
                open(os.path.join(d, 'scripts.inc'), 'w', encoding='utf-8').write(t)
                c['_dir'] = d
                reach.SCRIPT_DIR[c['name']] = d
        for c in pm: maps[c['name']] = c
        # buildings and rooms of the place (Route 16's house) follow the area their door is in; one entered from several areas
        # stays with the first
        bc = {mm['id']: n for n, mm in maps.items()}
        claimed = {}
        for i, c in enumerate(pm):
            todo = [c]
            while todo:
                cur = todo.pop()
                for e in cur.get('warp_events') or []:
                    dn = bc.get(e.get('dest_map'))
                    if dn and dn not in claimed and dn not in names and maps[dn].get('region_map_section') == sec:
                        claimed[dn] = i; todo.append(maps[dn])
        for dn, i in claimed.items():
            if i: maps[dn]['region_map_section'] = pm[i]['region_map_section']
        # sections: the first part keeps the section, named for its side
        for i, p in enumerate(parts):
            s = pm[i]['region_map_section']
            secname[s] = f"{base_name} ({p['tag']})"
            sections[pm[i]['name']] = s
        made[name] = names
        PART_NAMES.update(names)
    for n in list(world.by_const): world.by_const.pop(n)
    world.by_const.update({mm['id']: n for n, mm in maps.items()})
    world.grids = {k: v for k, v in world.grids.items() if k not in made}
    return made

def _edge_tiles(c, w, h):
    d = c.get('direction')
    if d == 'up': return [(x, 0) for x in range(w)]
    if d == 'down': return [(x, h - 1) for x in range(w)]
    if d == 'left': return [(0, y) for y in range(h)]
    if d == 'right': return [(w - 1, y) for y in range(h)]
    return []

def _edge_hits(p, c, w, h, world):
    """Does this connection of the map touch the part? (its edge strip, where the neighbour lines up, has a part tile)"""
    d = c.get('direction')
    if d not in OPP: return True  # dive / emerge
    dn = world.by_const.get(c.get('map'))
    g2 = world.grid(dn) if dn in world.maps else None
    if not g2: return True
    off = int(c.get('offset') or 0)
    n2 = g2[0] if d in ('up', 'down') else g2[1]
    for x, y in _edge_tiles(c, w, h):
        k = x if d in ('up', 'down') else y
        if 0 <= k - off < n2 and (x, y) in p['tiles']: return True
    return False

def _land_part(parts, other, cn, w, h, world):
    """The part of the map `other` walks into through connection cn: the one with most open edge tiles in the strip."""
    d = cn['direction']
    ow, oh = _grid_of(world, other)
    off = int(cn.get('offset') or 0)  # their column = ours + off -> our column = theirs - off
    side = OPP[d]  # the edge of this map that touches them
    n2 = ow if d in ('up', 'down') else oh
    score = [0] * len(parts)
    for x, y in _edge_tiles({'direction': side}, w, h):
        k = x if d in ('up', 'down') else y
        # their coordinate along the edge is ours + off
        if 0 <= k + off < n2:
            for i, p in enumerate(parts):
                if (x, y) in p['tiles']: score[i] += 1
    return max(range(len(parts)), key=lambda i: (score[i], -i))

def _grid_of(world, mapdict):
    n = next(n for n, mm in world.maps.items() if mm is mapdict)
    return world.grid(n)[:2]


def _reach(maps, by_const, start, skip, ok):
    """Every map you can walk or warp to from `start`, entering only maps for which ok(name) holds, never `skip`."""
    seen, st = set(), [start]
    while st:
        n = st.pop()
        if n in seen or n == skip or n not in maps or not ok(n): continue
        seen.add(n)
        m = maps[n]
        for d in [by_const.get(e.get('dest_map')) for e in m.get('warp_events') or []] + [by_const.get(c.get('map')) for c in m.get('connections') or []]:
            if d and d not in seen: st.append(d)
    return seen

def order(ORDER, made, maps, loc_id, rank, world, start):
    """ORDER ([(region, 'id id ...')]) with every extra area slotted in where the story first gets you to it: right after the
    first place, from the original's onwards, whose maps (walking only places up to there, never through the area itself)
    reach one of the area's doors or edges. Route 2's north half comes after Viridian Forest, whose gate you walk in by;
    Route 4's east half right after Route 4 (you come out of Mt. Moon, which is already behind it); a half you only reach
    through the original comes right after it."""
    rows = [(r, ids.split()) for r, ids in ORDER]
    flat = lambda: [i for _, ids in rows for i in ids]
    by_const = {mm['id']: n for n, mm in maps.items()}
    loc = lambda n: loc_id(maps[n]['region_map_section'])
    for name, names in sorted(made.items(), key=lambda kv: flat().index(loc(kv[1][0]))):  # earliest first, so later ones can walk through earlier areas
        keeper = loc(names[0])
        for nm in names[1:]:
            lid = loc(nm)
            mine = {n for n in maps if loc(n) == lid}  # the area and its buildings and gates
            nb = {d for n in mine for d in [by_const.get(e.get('dest_map')) for e in maps[n].get('warp_events') or []] + [by_const.get(c.get('map')) for c in maps[n].get('connections') or []] if d and d not in mine}
            f = flat(); kr = f.index(keeper)
            after = keeper
            for k in range(kr, len(f)) if not any(loc(d) == keeper for d in nb) else ():  # (a gate to the original: right after it)
                allowed = set(f[:k + 1])
                R = _reach(maps, by_const, start, nm, lambda n: loc(n) in allowed)
                if any(d in R for d in nb): after = f[k]; break
            for _, ids in rows:
                if after in ids: ids.insert(ids.index(after) + 1, lid); break
    return [(r, ' '.join(ids)) for r, ids in rows]


LAND = ('TALL_GRASS', 'LONG_GRASS', 'ASHGRASS', 'DEEP_SAND', 'MB_CAVE')

def has_ground(world, name, field):
    """Does this area have the ground a wild encounter table needs (grass for land_mons, water for surfing and rods, rocks to
    smash)? An area without any gets none of that table."""
    g = world.grid(name)
    names = {v: k for k, v in world.mb.items()}
    if field == 'land_mons': return any(any(k in names.get(c[2], '') for k in LAND) for c in g[2])
    if field in ('water_mons', 'fishing_mons'): return any(c[2] in world.surfable and c[2] not in world.waterfall for c in g[2])
    if field == 'rock_smash_mons':
        mask = reach.PART_MASKS.get(name)
        return any(o.get('graphics_id') == 'OBJ_EVENT_GFX_ROCK_SMASH_ROCK' and (mask is None or (o.get('x'), o.get('y')) in mask) for o in world.maps[name].get('object_events') or [])
    return True
