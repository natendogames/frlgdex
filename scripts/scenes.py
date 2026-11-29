# Which scripts the game runs on its own: a cutscene from stepping on a coord event, or a map script (on frame,
# on warp-in). A gift handed over in one of these is part of a scene you can't walk past, so the Before you leave card
# leaves it out. Same file in frlgdex, emeralddex and seaglassdex.
import glob, json, os, re

LABEL = re.compile(r'^(\w+)::?\s*$', re.M)
REF = re.compile(r'\b([A-Za-z]\w*_(?:EventScript|MapScript|OnFrame|OnTransition|OnWarp|OnLoad|OnResume)\w*|EventScript_\w+|Common_EventScript_\w+)\b')

def _labels(root):
    out = {}
    files = glob.glob(os.path.join(root, 'data/maps/*/scripts.inc')) + glob.glob(os.path.join(root, 'data/scripts/*.inc'))
    for f in files:
        txt = open(f, encoding='utf-8', errors='replace').read()
        for l, b in re.findall(r'^(\w+)::?\n(.*?)(?=^\w+::?\n|\Z)', txt, re.S | re.M):
            out.setdefault(l, b)
    return out

def scene_labels(root):
    """{map name: set of script labels the game can run on that map without you talking to anyone}"""
    labels = _labels(root)
    def reach(starts):
        seen, todo = set(), list(starts)
        while todo:
            x = todo.pop()
            if x in seen or x not in labels: continue
            seen.add(x)
            todo += REF.findall(labels[x])
        return seen
    out = {}
    for mj in glob.glob(os.path.join(root, 'data/maps/*/map.json')):
        m = json.load(open(mj, encoding='utf-8'))
        name = os.path.basename(os.path.dirname(mj))
        starts = [c['script'] for c in m.get('coord_events') or [] if c.get('script') and c['script'] != '0x0']
        starts += [l for l in labels if l == name + '_MapScripts' or l.startswith(name + '_MapScript') or l.startswith(name + '_On')]
        out[name] = reach(starts)
    return out
