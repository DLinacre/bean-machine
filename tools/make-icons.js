#!/usr/bin/env node
/* Generate PWA icons (192/512 PNG) without external deps — pure Node zlib PNG. */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

/* ---------- tiny PNG encoder (RGBA8, no interlace) ---------- */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- drawing helpers ---------- */
function makeCanvas(size) {
  const data = Buffer.alloc(size * size * 4);
  return { size, data };
}
function blendPixel(c, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= c.size || y >= c.size || a <= 0) return;
  const i = (y * c.size + x) * 4;
  const na = a + (c.data[i + 3] / 255) * (1 - a);
  if (na <= 0) return;
  c.data[i] = Math.round((r * a + c.data[i] * (c.data[i + 3] / 255) * (1 - a)) / na);
  c.data[i + 1] = Math.round((g * a + c.data[i + 1] * (c.data[i + 3] / 255) * (1 - a)) / na);
  c.data[i + 2] = Math.round((b * a + c.data[i + 2] * (c.data[i + 3] / 255) * (1 - a)) / na);
  c.data[i + 3] = Math.round(na * 255);
}
function fillRoundedRect(c, x0, y0, w, h, rad, [r, g, b]) {
  for (let y = 0; y < c.size; y++) {
    for (let x = 0; x < c.size; x++) {
      const qx = Math.max(x0 + rad - x, x - (x0 + w - rad), 0);
      const qy = Math.max(y0 + rad - y, y - (y0 + h - rad), 0);
      const d = Math.hypot(qx, qy) - rad;
      const a = d <= -1 ? 1 : d >= 0 ? 0 : -(d + 1) / 2; // AA ramp of 1px
      if (a > 0) blendPixel(c, x, y, r, g, b, a);
    }
  }
}
function fillCircle(c, cx, cy, rad, colorAt, outline) {
  const s = 3; // supersampling
  for (let y = 0; y < c.size; y++) {
    for (let x = 0; x < c.size; x++) {
      let hits = 0, tot = 0;
      for (let sy = 0; sy < s; sy++) {
        for (let sx = 0; sx < s; sx++) {
          const px = x + (sx + 0.5) / s;
          const py = y + (sy + 0.5) / s;
          tot++;
          if (Math.hypot(px - cx, py - cy) <= rad) hits++;
        }
      }
      const cov = hits / tot;
      if (cov <= 0) continue;
      const [r, g, b] = colorAt(x, y);
      blendPixel(c, x, y, r, g, b, cov);
    }
  }
  if (outline) {
    const [or, og, ob, oa] = outline;
    for (let y = 0; y < c.size; y++) {
      for (let x = 0; x < c.size; x++) {
        const d = Math.hypot(x - cx, y - cy);
        const band = Math.abs(d - (rad - 3));
        if (band < 1.5) blendPixel(c, x, y, or, og, ob, oa * (1 - band / 1.5));
      }
    }
  }
}
function fillEllipseAA(c, cx, cy, rx, ry, [r, g, b, a]) {
  const s = 3;
  for (let y = Math.max(0, Math.floor(cy - ry) - 2); y < Math.min(c.size, Math.ceil(cy + ry) + 2); y++) {
    for (let x = Math.max(0, Math.floor(cx - rx) - 2); x < Math.min(c.size, Math.ceil(cx + rx) + 2); x++) {
      let hits = 0, tot = 0;
      for (let sy = 0; sy < s; sy++) {
        for (let sx = 0; sx < s; sx++) {
          const px = x + (sx + 0.5) / s - cx;
          const py = y + (sy + 0.5) / s - cy;
          tot++;
          if ((px * px) / (rx * rx) + (py * py) / (ry * ry) <= 1) hits++;
        }
      }
      const cov = (hits / tot) * a;
      if (cov > 0) blendPixel(c, x, y, r, g, b, cov);
    }
  }
}

/* ---------- the icon ---------- */
function beanColorAt(base, light, dark) {
  return (x, y) => {
    // radial-ish gradient: light toward upper-left of the bean
    const t = Math.min(1, Math.hypot(x, y) / 100);
    const mix = (a, b2, t2) => Math.round(a + (b2 - a) * t2);
    if (t < 0.5) {
      const k = t / 0.5;
      return [mix(light[0], base[0], k), mix(light[1], base[1], k), mix(light[2], base[2], k)];
    }
    const k = (t - 0.5) / 0.5;
    return [mix(base[0], dark[0], k), mix(base[1], dark[1], k), mix(base[2], dark[2], k)];
  };
}

function renderIcon(size) {
  const c = makeCanvas(size);
  const u = size / 512; // scale from design units
  // background rounded square
  fillRoundedRect(c, 0, 0, size, size, 96 * u, [43, 30, 94]);
  // subtle top glow
  for (let y = 0; y < size * 0.5; y++) {
    for (let x = 0; x < size; x++) {
      const a = (1 - y / (size * 0.5)) * 0.12;
      blendPixel(c, x, y, 120, 90, 220, a);
    }
  }

  const beans = [
    { cx: 180, cy: 300, r: 86, base: [255, 90, 90], light: [255, 176, 176], dark: [210, 55, 55] },
    { cx: 332, cy: 300, r: 86, base: [77, 166, 255], light: [183, 219, 255], dark: [43, 127, 212] },
    { cx: 256, cy: 170, r: 86, base: [255, 210, 63], light: [255, 234, 163], dark: [217, 168, 0] },
    { cx: 256, cy: 368, r: 70, base: [76, 217, 100], light: [177, 240, 192], dark: [47, 168, 74] },
  ];

  for (const b of beans) {
    // gradient shifts toward the bean center
    const colorAt = (x, y) => {
      const dx = (x - b.cx * u) / (b.r * u);
      const dy = (y - b.cy * u) / (b.r * u);
      const t = Math.min(1, Math.hypot(dx + 0.35, dy + 0.4));
      const mix = (a, b2, k) => Math.round(a + (b2 - a) * k);
      if (t < 0.55) {
        const k = t / 0.55;
        return [mix(b.light[0], b.base[0], k), mix(b.light[1], b.base[1], k), mix(b.light[2], b.base[2], k)];
      }
      const k = (t - 0.55) / 0.45;
      return [mix(b.base[0], b.dark[0], k), mix(b.base[1], b.dark[1], k), mix(b.base[2], b.dark[2], k)];
    };
    fillCircle(c, b.cx * u, b.cy * u, b.r * u, colorAt, [28, 20, 64, 0.9]);
  }

  // eyes
  const eyes = [
    [156, 286], [206, 286], [308, 286], [358, 286],
    [232, 156], [282, 156], [236, 356], [278, 356],
  ];
  for (const [ex, ey] of eyes) {
    fillEllipseAA(c, ex * u, ey * u, 26 * u, 30 * u, [255, 255, 255, 1]);
    fillEllipseAA(c, ex * u, (ey + 6) * u, 12 * u, 13 * u, [38, 36, 58, 1]);
    fillEllipseAA(c, (ex - 4) * u, (ey + 2) * u, 4 * u, 4 * u, [255, 255, 255, 0.95]);
  }
  return encodePNG(size, size, c.data);
}

for (const size of [192, 512]) {
  writeFileSync(new URL(`../icons/icon-${size}.png`, import.meta.url), renderIcon(size));
  console.log(`icons/icon-${size}.png written`);
}
