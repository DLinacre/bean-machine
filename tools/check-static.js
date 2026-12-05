/* Static application integrity check — run with: node tools/check-static.js
 *
 * Verifies that every file the shipped app needs actually exists and that
 * index.html, sw.js and the web manifest only reference files that are
 * present. Pure Node, no dependencies — runs as a CI gate before tests. */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
let checked = 0;

function need(relPath, why) {
  const clean = relPath.replace(/^\.\//, '');
  if (!clean || clean === '.') return; // './' = directory root itself
  checked++;
  if (!existsSync(join(root, clean))) failures.push(`missing: ${clean}  (${why})`);
}

/* 1. Required application files */
const REQUIRED = [
  ['index.html', 'app shell'],
  ['manifest.webmanifest', 'PWA manifest'],
  ['sw.js', 'service worker'],
  ['css/style.css', 'stylesheet'],
  ['js/main.js', 'entry point'],
  ['js/game.js', 'game orchestrator'],
  ['js/engine.js', 'simulation engine'],
  ['js/ai.js', 'AI opponent'],
  ['js/render.js', 'renderer'],
  ['js/input.js', 'input handling'],
  ['js/audio.js', 'audio'],
  ['js/net.js', 'networking'],
  ['js/portraits.js', 'opponent portraits'],
  ['vendor/peerjs.min.js', 'WebRTC library'],
  ['icons/icon.svg', 'icon source'],
  ['icons/icon-192.png', 'PWA icon 192'],
  ['icons/icon-512.png', 'PWA icon 512'],
  ['README.md', 'documentation'],
];
for (const [file, why] of REQUIRED) need(file, `required ${why}`);

/* 2. Every local src/href referenced by index.html must exist */
const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const ref = m[1];
  if (/^(https?:|data:|mailto:|#)/.test(ref)) continue;
  need(ref, 'referenced by index.html');
}
if (!/<script[^>]+src="js\/main\.js"/.test(html)) {
  failures.push('index.html does not load js/main.js (entry point missing)');
}
if (!html.includes('rel="manifest"')) {
  failures.push('index.html has no manifest link');
}

/* 3. Every relative ES-module import must resolve to an existing file */
const importDirs = ['js', 'tests', 'tools'];
for (const dir of importDirs) {
  const absDir = join(root, dir);
  if (!existsSync(absDir)) continue;
  for (const f of readdirSync(absDir)) {
    if (!f.endsWith('.js')) continue;
    const src = readFileSync(join(absDir, f), 'utf8');
    for (const m of src.matchAll(/from\s+'(\.[^']+)'/g)) {
      need(posix.normalize(posix.join(dir, m[1])), `imported by ${dir}/${f}`);
    }
    for (const m of src.matchAll(/import\('(\.[^']+)'\)/g)) {
      need(posix.normalize(posix.join(dir, m[1])), `dynamic import in ${dir}/${f}`);
    }
  }
}

/* 4. Every asset the service worker precaches must exist (offline shell) */
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const assetList = sw.match(/const ASSETS = \[([\s\S]*?)\]/);
if (!assetList) {
  failures.push('sw.js: could not find ASSETS list');
} else {
  for (const m of assetList[1].matchAll(/'([^']+)'/g)) {
    need(m[1], 'precached by sw.js');
  }
}
if (!/const VERSION = 'bean-machine-v\d+'/.test(sw)) {
  failures.push("sw.js: VERSION must match 'bean-machine-v<number>' (versioned cache)");
}

/* 5. Web manifest must parse and its icons must exist */
let manifest;
try {
  manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
} catch (e) {
  failures.push(`manifest.webmanifest: invalid JSON (${e.message})`);
}
if (manifest) {
  if (!manifest.name || !manifest.start_url || !manifest.display) {
    failures.push('manifest.webmanifest: name, start_url and display are required');
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    failures.push('manifest.webmanifest: no icons declared');
  } else {
    for (const icon of manifest.icons) {
      need(icon.src, 'manifest icon');
      if (!icon.sizes || !icon.type) {
        failures.push(`manifest.webmanifest: icon ${icon.src} missing sizes/type`);
      }
    }
  }
}

/* 6. Icon sizes must match declared dimensions (headers, not pixels-perfect) */
function pngSize(relPath) {
  const buf = readFileSync(join(root, relPath));
  if (buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
if (manifest?.icons) {
  for (const icon of manifest.icons) {
    if (!icon.src.endsWith('.png')) continue;
    const size = pngSize(icon.src);
    const declared = parseInt(icon.sizes, 10);
    if (!size) { failures.push(`${icon.src}: not a valid PNG`); continue; }
    if (size.w !== declared || size.h !== declared) {
      failures.push(`${icon.src}: is ${size.w}x${size.h} but manifest declares ${icon.sizes}`);
    }
  }
}

/* Report */
if (failures.length) {
  console.error(`static integrity check FAILED (${failures.length} problem(s)):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`static integrity check OK — ${checked} file references verified`);
