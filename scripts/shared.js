'use strict';
// Shared code lives in shared/ and must be byte-identical in the FRLG, Emerald and Seaglass repos.
//   node scripts/shared.js write            record the hashes of shared/*.js in shared/MANIFEST.json (run after editing shared/)
//   node scripts/shared.js check            fail if a shared file does not match MANIFEST.json (catches an edit that skipped `write`)
//   node scripts/shared.js pull <dir>       copy shared/ and the mirrored files from a sibling checkout (the other two repos), then run `write`
//   node scripts/shared.js remote           fail if another repo's shared files differ from this one (CI). It reads
//                                           shared/MANIFEST.json from each sibling repo, on the branch of the same name
//                                           when there is one (a change made in all three repos on one branch), else main.
// Game-specific settings go in game-config.js, never in shared/.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'shared'), MAN = path.join(DIR, 'MANIFEST.json');
const REPOS = ['frlgdex', 'emeralddex', 'seaglassdex'], OWNER = 'natendogames';
// Files outside shared/ that must also be identical in all three repos (they run from where they are: build scripts, tests).
// shared/*.js is included automatically. To share another file, add it here, run `write`, and copy it to the other repos.
const MIRRORED = [
  'scripts/shared.js', 'scripts/mapdraw.py', 'scripts/build_builds.py', 'scripts/scenes.py', 'scripts/verify_bulbapedia.py', 'scripts/worldmap.py', 'scripts/parts.py',
  'tests/harness.js', 'tests/shell.js', 'tests/upnext.js', 'tests/goals.js', 'tests/autoteam.js', 'tests/caught_link.js', 'tests/grind.js', 'tests/high_value.js',
  'tests/item_maps.js', 'tests/later_hidden.js', 'tests/map_exits.js', 'tests/map_layers.js', 'tests/map_wanted.js', 'tests/map_trainer_cards.js', 'tests/map_zones.js',
  'tests/map_zoom.js', 'tests/missables.js', 'tests/pagenav.js', 'tests/route_legal.js', 'tests/route_order.js', 'tests/route_sense.js', 'tests/sync_state.js',
  'tests/walk_order.js', 'tests/walk_tour.js', 'tests/walkthrough.js', 'tests/world_map.js', 'tests/parts.js'];
const hash = f => crypto.createHash('sha256').update(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);
const files = () => [...fs.readdirSync(DIR).filter(f => f.endsWith('.js')).map(f => 'shared/' + f), ...MIRRORED].sort();
const current = () => Object.fromEntries(files().map(f => [f, hash(path.join(ROOT, f))]));
const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().filter(k => a[k] !== b[k]);

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'write') {
    fs.writeFileSync(MAN, JSON.stringify(current(), null, 1) + '\n');
    console.log('wrote shared/MANIFEST.json (' + files().length + ' files)');
  } else if (cmd === 'check') {
    const bad = diff(current(), JSON.parse(fs.readFileSync(MAN, 'utf8')));
    if (bad.length) { console.error('shared/ does not match MANIFEST.json: ' + bad.join(', ') + '\nIf you meant to change shared code: node scripts/shared.js write, then copy the change to the other two repos (node scripts/shared.js pull ../<repo>).'); process.exit(1); }
    console.log('shared/ matches its manifest');
  } else if (cmd === 'pull') {
    const src = path.join(path.resolve(arg || ''), 'shared');
    if (!arg || !fs.existsSync(src)) { console.error('usage: node scripts/shared.js pull <other repo folder>'); process.exit(1); }
    const from = path.resolve(arg);
    for (const f of fs.readdirSync(src).filter(f => f.endsWith('.js'))) fs.copyFileSync(path.join(src, f), path.join(DIR, f));
    for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.js'))) if (!fs.existsSync(path.join(src, f))) fs.unlinkSync(path.join(DIR, f));
    for (const f of MIRRORED) if (fs.existsSync(path.join(from, f))) fs.copyFileSync(path.join(from, f), path.join(ROOT, f));
    fs.writeFileSync(MAN, JSON.stringify(current(), null, 1) + '\n');
    console.log('pulled shared/ from ' + src);
  } else if (cmd === 'remote') {
    const mine = current(), self = (process.env.GITHUB_REPOSITORY || '').split('/')[1] || path.basename(ROOT);
    const branch = process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME || '';
    const get = async (repo, ref) => { const r = await fetch(`https://raw.githubusercontent.com/${OWNER}/${repo}/${ref}/shared/MANIFEST.json`); return r.ok ? r.json() : null; };
    let bad = 0;
    for (const repo of REPOS.filter(r => r !== self)) {
      const m = (branch && await get(repo, branch)) || await get(repo, 'main');
      if (!m) { console.error(`${repo}: could not read shared/MANIFEST.json`); bad++; continue; }
      const d = diff(mine, m);
      if (d.length) { console.error(`${repo} differs from this repo in shared/: ${d.join(', ')}`); bad++; } else console.log(`${repo}: shared/ identical`);
    }
    if (bad) { console.error('\nShared code must be identical in all three repos. Make the same change on a branch with the same name in each repo (node scripts/shared.js pull ../<repo>).'); process.exit(1); }
  } else { console.error('usage: node scripts/shared.js write|check|pull <dir>|remote'); process.exit(1); }
}
main().catch(e => { console.error(e); process.exit(1); });
