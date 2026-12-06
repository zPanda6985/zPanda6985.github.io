// Draws the Uni-Planer icon (ink-blue tile, notebook page, highlighter mark) as PNG files.
// Usage: node tools/make-icons.mjs  -> icons/*.png and android/app/src/main/res/mipmap-*/ic_launcher.png
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const BLUE = hex('#2340c8'), WHITE = hex('#ffffff'), YELLOW = hex('#ffe14d'), LINE = hex('#9aa8e6');

// shapes in a 256-unit design space
const inRRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const inCapsule = (x, y, x0, x1, yc, w) => {
  const cx = Math.min(Math.max(x, x0), x1);
  return (x - cx) ** 2 + (y - yc) ** 2 <= (w / 2) ** 2;
};

// returns [r,g,b,a] for a design-space point; mode: 'tile' (rounded tile), 'full' (square, maskable)
function sample(x, y, mode) {
  let col = null;
  if (mode === 'full') col = BLUE;
  else if (inRRect(x, y, 8, 8, 248, 248, 56)) col = BLUE;
  if (!col) return null;
  // the content sits a little smaller for maskable icons (safe zone)
  const s = mode === 'full' ? 1.12 : 1;
  const u = 128 + (x - 128) * s, v = 128 + (y - 128) * s;
  if (inRRect(u, v, 60, 40, 196, 216, 14)) {
    col = WHITE;
    if (u >= 96 && u <= 178 && v >= 82 && v <= 108) col = YELLOW;
    if (inCapsule(u, v, 98, 176, 140, 9) || inCapsule(u, v, 98, 152, 172, 9)) col = LINE;
    if (Math.abs(u - 80) <= 2.5 && v >= 40 && v <= 216 && Math.floor((v - 40) / 8) % 2 === 0) col = BLUE;
  }
  return col;
}

function draw(size, mode) {
  const SS = 4, buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = ((px + (sx + 0.5) / SS) / size) * 256, y = ((py + (sy + 0.5) / SS) / size) * 256;
        const c = sample(x, y, mode);
        if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
      }
      const i = (py * size + px) * 4;
      if (a) { buf[i] = r / a; buf[i + 1] = g / a; buf[i + 2] = b / a; buf[i + 3] = (a / (SS * SS)) * 255; }
    }
  }
  return encodePNG(size, size, buf);
}

function write(rel, size, mode) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, draw(size, mode));
  console.log('wrote', rel);
}

write('icons/icon-192.png', 192, 'tile');
write('icons/icon-512.png', 512, 'tile');
write('icons/maskable-512.png', 512, 'full');
for (const [d, s] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
  write(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`, s, 'tile');
}
