/* Portrait asset tests — run with: node tests/portraits.test.js
 * Guards the 13 Scenario opponent portraits: presence, structure,
 * expressions, originality, and offline safety (no external URLs). */
import { portraitSVG, portraitMarkup, PORTRAIT_COUNT, PORTRAIT_NAMES } from '../js/portraits.js';
import { STAGES } from '../js/game.js';

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.error(`  ✗ FAIL: ${msg}`); }
}
function section(name) { console.log(`\n${name}`); }

section('Portrait count matches the Scenario roster');
ok(PORTRAIT_COUNT === 13, `13 portraits (${PORTRAIT_COUNT})`);
ok(PORTRAIT_NAMES.length === STAGES.length,
  `names array matches STAGES (${PORTRAIT_NAMES.length}/${STAGES.length})`);

section('Every stage has a well-formed portrait SVG');
const EXPRS = ['default', 'surprised', 'worried', 'defeated', 'victorious'];
for (let i = 0; i < 13; i++) {
  const svg = portraitSVG(i);
  const name = PORTRAIT_NAMES[i].name;
  const checks = [
    [svg.startsWith('<svg'), 'opens with <svg'],
    [svg.includes('viewBox="0 0 200 200"'), '200x200 viewBox'],
    [svg.includes('xmlns="http://www.w3.org/2000/svg"'), 'inline xmlns (no external ref)'],
    [svg.includes(`aria-label="${name},`), `aria-label carries name (${name})`],
    [/class="face" transform="translate\(/.test(svg), 'face anchored at robot origin'],
    [svg.includes('stroke="#1c1440"') || svg.includes('stroke=\'#1c1440\''), 'bold cartoon outline'],
  ];
  for (const expr of EXPRS) {
    checks.push([svg.includes(`expr-${expr}`), `has .expr-${expr}`]);
  }
  const bad = checks.filter(([c]) => !c).map(([, m]) => m);
  ok(bad.length === 0, `${String(i + 1).padStart(2, '0')} ${name}: ${bad.length ? 'FAILED → ' + bad.join('; ') : 'all structural checks pass'}`);
}

section('Portraits are original and offline-safe');
{
  const all = Array.from({ length: 13 }, (_, i) => portraitSVG(i)).join('\n');
  ok(!/https?:\/\/(?!www\.w3\.org)/.test(all), 'no external URLs (except SVG xmlns)');
  ok(!/<img|<image|url\(/i.test(all), 'no external image references');
  const banned = ['sega', 'sonic', 'robotnik', 'eggman', 'chao', 'nintendo', 'mario', 'konami'];
  const hits = banned.filter((b) => all.toLowerCase().includes(b));
  ok(hits.length === 0, hits.length ? `banned terms: ${hits.join(', ')}` : 'no third-party character terms');
  const sizes = Array.from({ length: 13 }, (_, i) => portraitSVG(i).length);
  ok(Math.max(...sizes) < 8000, `all portraits compact (max ${Math.max(...sizes)} bytes)`);
}

section('Expression markup switches via portraitMarkup()');
{
  const m = portraitMarkup(0, 'surprised');
  ok(m.includes('class="portrait expr-surprised"'), 'portraitMarkup sets expression class');
  ok(m.includes('expr-default'), 'default face still present for CSS switching');
  const d = portraitMarkup(5);
  ok(d.includes('class="portrait expr-default"'), 'defaults to expr-default');
}

section('Each robot has a distinct silhouette (body markup differs per stage)');
{
  const bodies = new Set();
  for (let i = 0; i < 13; i++) {
    const svg = portraitSVG(i);
    // body = content between the shared outer <g …> and the face anchor
    const start = svg.indexOf('>', svg.indexOf('<g ')) + 1;
    const body = svg.slice(start, svg.indexOf('class="face"'));
    bodies.add(body.replace(/\s+/g, ' ').trim().slice(0, 160));
  }
  ok(bodies.size === 13, `13 unique silhouette prefixes (${bodies.size})`);
}

console.log(`\n${'='.repeat(40)}\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
