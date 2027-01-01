/* 生成应用图标 build/icon.png（256×256，纯 Node 实现 PNG 编码） */
'use strict';

const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const SIZE = 256;

/* ---------- PNG 编码 ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/* ---------- 绘制（SDF 抗锯齿）：蓝底圆角方块 + 白色桌面 + 三个小物品 ---------- */
const BG = [59, 130, 246];    // #3b82f6
const DESK = [255, 255, 255];
const ITEM = [219, 234, 254]; // #dbeafe

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(px - cx) - (hw - r), 0);
  const dy = Math.max(Math.abs(py - cy) - (hh - r), 0);
  return Math.hypot(dx, dy) - r;
}
function sdCircle(px, py, cx, cy, r) { return Math.hypot(px - cx, py - cy) - r; }
// SDF 值（像素单位）→ 覆盖度 0..1
function cover(d) { return Math.max(0, Math.min(1, 0.5 - d)); }

const pixels = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const px = x + 0.5, py = y + 0.5;
    let r = 0, g = 0, b = 0, a = 0;
    const over = (src, sa) => {
      if (sa <= 0) return;
      r = src[0] * sa + r * (1 - sa);
      g = src[1] * sa + g * (1 - sa);
      b = src[2] * sa + b * (1 - sa);
      a = sa + a * (1 - sa);
    };
    over(BG, cover(sdRoundRect(px, py, 128, 128, 122, 122, 52)));   // 背景
    over(DESK, cover(sdRoundRect(px, py, 128, 118, 52, 22, 12)));   // 桌面
    over(ITEM, cover(sdRoundRect(px, py, 92, 108, 14, 9, 4)));      // 物品一
    over(ITEM, cover(sdRoundRect(px, py, 124, 108, 14, 9, 4)));     // 物品二
    over(ITEM, cover(sdCircle(px, py, 164, 128, 10)));              // 圆形物品
    const i = (y * SIZE + x) * 4;
    pixels[i] = Math.round(r);
    pixels[i + 1] = Math.round(g);
    pixels[i + 2] = Math.round(b);
    pixels[i + 3] = Math.round(a * 255);
  }
}

// 原始扫描线（每行首字节为 filter=0）
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  pixels.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;  // 位深
ihdr[9] = 6;  // RGBA
// 10..12: compression/filter/interlace = 0

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
console.log('已生成 build/icon.png (' + png.length + ' 字节)');
