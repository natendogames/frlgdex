'use strict';
// The offline shell (sw.js) must parse, list every script the page loads, and name only files that exist.
// A broken sw.js silently turns off offline use. Run: node tests/shell.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const fails = [];
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
try { new vm.Script(sw); } catch (e) { fails.push('sw.js does not parse: ' + e.message); }
const m = /const SHELL = (\[[\s\S]*?\]);/.exec(sw);
if (!m) fails.push('sw.js has no SHELL list');
else {
  const shell = eval(m[1]);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(x => x[1]);
  for (const s of [...scripts, 'index.html', 'styles.css']) if (!shell.includes(s)) fails.push(`SHELL is missing ${s}`);
  for (const s of shell) if (s !== './' && !fs.existsSync(path.join(ROOT, s))) fails.push(`SHELL names ${s}, which does not exist`);
  const files = require('./files.json');
  for (const f of files) if (!scripts.includes(f)) fails.push(`tests/files.json lists ${f}, but index.html does not load it`);
  for (const f of scripts) if (f !== 'app.js' && !files.includes(f)) fails.push(`index.html loads ${f}, but tests/files.json does not list it`);
  const order = i => scripts.indexOf(i);
  if (scripts.indexOf('game-config.js') < 0) fails.push('index.html does not load game-config.js');
}
if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
console.log('offline shell OK');
