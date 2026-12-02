// Writes the list of portrait images referenced from content markdown.
// It is the data half of the image-size rule in src/imageSize.ts, which the
// web renderer and the email renderer both import. Knowing the shape at build
// time means neither renderer has to measure an image after it loads.
//
// Dimensions are read from file headers (PNG, GIF, WebP, JPEG with EXIF
// orientation), so the build needs no image library and runs anywhere.

import { readdir, readFile, writeFile, open } from 'node:fs/promises';
import { join } from 'node:path';

const HEAD_BYTES = 512 * 1024; // enough to reach a JPEG's SOF past its EXIF

async function readHead(path) {
  const fh = await open(path, 'r');
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await fh.read(buf, 0, HEAD_BYTES, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

function jpegOrientation(b, start) {
  // APP1 payload: "Exif\0\0" then a TIFF header.
  if (b.toString('ascii', start, start + 4) !== 'Exif') return 1;
  const t = start + 6;
  const le = b.toString('ascii', t, t + 2) === 'II';
  const u16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const ifd = t + u32(t + 4);
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return 1;
}

function dimensions(b) {
  if (b.length < 30) return null;
  // PNG
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  // GIF
  if (b.toString('ascii', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  // WebP
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') {
      const [b0, b1, b2, b3] = [b[21], b[22], b[23], b[24]];
      return [1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))];
    }
    if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    return null;
  }
  // JPEG: walk segments, note EXIF orientation, stop at the first SOF.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    let orientation = 1;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) return null;
      const m = b[o + 1];
      const len = b.readUInt16BE(o + 2);
      if (m === 0xe1) orientation = jpegOrientation(b, o + 4);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = b.readUInt16BE(o + 5);
        const w = b.readUInt16BE(o + 7);
        return orientation >= 5 ? [h, w] : [w, h];
      }
      o += 2 + len;
    }
  }
  return null;
}

async function markdownFiles(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await markdownFiles(p)));
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

export async function buildImagePortraits(contentRoot, outFile) {
  const imageDir = join(contentRoot, 'asset/image');
  const names = new Set();
  for (const f of await markdownFiles(contentRoot)) {
    const md = await readFile(f, 'utf8');
    for (const m of md.matchAll(/!\[\[([^\]\n|]+)/g)) names.add(m[1].trim());
  }
  const portraits = [];
  for (const name of names) {
    let dims = null;
    try { dims = dimensions(await readHead(join(imageDir, name))); } catch { /* missing file */ }
    if (dims && dims[1] > dims[0]) portraits.push(name);
  }
  portraits.sort();
  await writeFile(outFile, JSON.stringify(portraits, null, 0) + '\n');
  return portraits.length;
}
