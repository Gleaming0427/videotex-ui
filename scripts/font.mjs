// Builds Videotex UI, the pixel font of videotex-ui, and embeds it in src/styles/videotex.css.
//
//   node scripts/font.mjs          rewrite the @font-face block of videotex.css
//   node scripts/font.mjs --check  fail if the block does not match src/core/font.ts
//
// The glyphs come from src/core/font.ts. The lit dots of each glyph become rectangles in a TrueType
// outline: 1 dot = 100 units, 1 em = the 10-dot height of a cell, so the font lands on whole pixels
// when a dot is a whole number of pixels. The font is wrapped in WOFF2 (Node's Brotli, no table
// transforms) and embedded as a data URL, so the npm package and the shadcn copies need no font file.
// Reading the TypeScript file directly needs Node 22.18 or later.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { FONT_BASELINE, FONT_CHARACTERS, FONT_FAMILY, glyphBitmap } from '../src/core/font.ts';

const root = resolve(import.meta.dirname, '..');
const CSS_FILE = join(root, 'src/styles/videotex.css');

const CELL_W = 8;
const CELL_H = 10;
const DOT = 100;
const UNITS_PER_EM = CELL_H * DOT;
const ADVANCE = CELL_W * DOT;
const ASCENT = FONT_BASELINE * DOT;
const DESCENT = (CELL_H - FONT_BASELINE) * DOT;
const VERSION = '1.000';
const POSTSCRIPT_NAME = 'VideotexUI-Regular';
const COPYRIGHT = 'Copyright 2026, The videotex-ui Project Authors (https://github.com/Gleaming0427/videotex-ui)';
const LICENSE = 'This Font Software is licensed under the SIL Open Font License, Version 1.1.';
const LICENSE_URL = 'https://openfontlicense.org';
/** Fixed creation date, so that the same glyphs always give the same font. */
const CREATED = Date.UTC(2026, 10, 30) / 1000 + 2082844800; // seconds since 1904-01-01

export const CSS_START = '/* Videotex UI, the pixel font of videotex-ui';
export const CSS_END = '/* End of the generated font. */';

/** Big-endian binary writer. */
class Writer {
  bytes = [];
  u8(v) { this.bytes.push(v & 0xff); return this; }
  u16(v) { return this.u8(v >> 8).u8(v); }
  i16(v) { return this.u16(v & 0xffff); }
  u32(v) { return this.u16((v >>> 16) & 0xffff).u16(v & 0xffff); }
  tag(s) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
  raw(buffer) { for (const b of buffer) this.bytes.push(b); return this; }
  buffer() { return Buffer.from(this.bytes); }
}

/** Lit dots as rectangles: runs on each row, merged with the same run on the rows below. */
function rectangles(bitmap) {
  const done = [];
  let open = new Map();
  for (let row = 0; row < CELL_H; row++) {
    const next = new Map();
    for (let col = 0; col < CELL_W; ) {
      if (!(bitmap[row] & (1 << (CELL_W - 1 - col)))) { col++; continue; }
      const start = col;
      while (col < CELL_W && bitmap[row] & (1 << (CELL_W - 1 - col))) col++;
      const key = `${start},${col}`;
      const rect = open.get(key) ?? { x0: start, x1: col, top: row, bottom: row };
      rect.bottom = row + 1;
      open.delete(key);
      next.set(key, rect);
    }
    done.push(...open.values());
    open = next;
  }
  done.push(...open.values());
  return done.sort((a, b) => a.top - b.top || a.x0 - b.x0);
}

/** One glyph: its TrueType data (empty for a blank glyph) and its bounds. */
function glyph(bitmap) {
  const rects = bitmap ? rectangles(bitmap) : [];
  if (rects.length === 0) return { data: Buffer.alloc(0), points: 0, contours: 0, xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
  // Clockwise contours (y up), as TrueType expects for filled shapes.
  const points = rects.flatMap(({ x0, x1, top, bottom }) => {
    const left = x0 * DOT, right = x1 * DOT, high = (FONT_BASELINE - top) * DOT, low = (FONT_BASELINE - bottom) * DOT;
    return [[left, low], [left, high], [right, high], [right, low]];
  });
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const bounds = { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
  const w = new Writer().i16(rects.length).i16(bounds.xMin).i16(bounds.yMin).i16(bounds.xMax).i16(bounds.yMax);
  rects.forEach((_, i) => w.u16(i * 4 + 3));
  w.u16(0); // no instructions
  points.forEach(() => w.u8(0x01)); // on-curve points, coordinates as 16-bit deltas
  let x = 0, y = 0;
  for (const [px] of points) { w.i16(px - x); x = px; }
  for (const [, py] of points) { w.i16(py - y); y = py; }
  while (w.bytes.length % 4) w.u8(0);
  return { data: w.buffer(), points: points.length, contours: rects.length, ...bounds };
}

function cmap(codes) {
  // Format 4: one segment per run of consecutive code points, glyph ids following code point order.
  const segments = [];
  codes.forEach((code, i) => {
    const gid = i + 1;
    const last = segments.at(-1);
    if (last && code === last.end + 1 && gid - code === last.delta) last.end = code;
    else segments.push({ start: code, end: code, delta: gid - code });
  });
  segments.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const segX2 = segments.length * 2;
  const searchRange = 2 * 2 ** Math.floor(Math.log2(segments.length));
  const sub = new Writer().u16(4).u16(16 + segments.length * 8).u16(0).u16(segX2).u16(searchRange)
    .u16(Math.floor(Math.log2(segments.length))).u16(segX2 - searchRange);
  segments.forEach((s) => sub.u16(s.end));
  sub.u16(0);
  segments.forEach((s) => sub.u16(s.start));
  segments.forEach((s) => sub.i16(s.delta));
  segments.forEach(() => sub.u16(0));
  // Unicode (0, 3) and Windows Unicode BMP (3, 1) records share the subtable.
  return new Writer().u16(0).u16(2).u16(0).u16(3).u32(20).u16(3).u16(1).u32(20).raw(sub.buffer()).buffer();
}

function name() {
  const strings = [
    [0, COPYRIGHT], [1, FONT_FAMILY], [2, 'Regular'], [3, `${VERSION};NONE;${POSTSCRIPT_NAME}`],
    [4, `${FONT_FAMILY} Regular`], [5, `Version ${VERSION}`], [6, POSTSCRIPT_NAME], [13, LICENSE], [14, LICENSE_URL],
  ];
  const w = new Writer().u16(0).u16(strings.length).u16(6 + strings.length * 12);
  const storage = new Writer();
  for (const [id, text] of strings) {
    const utf16 = Buffer.from(text, 'utf16le').swap16();
    w.u16(3).u16(1).u16(0x0409).u16(id).u16(utf16.length).u16(storage.bytes.length);
    storage.raw(utf16);
  }
  return w.raw(storage.buffer()).buffer();
}

function checksum(buffer) {
  const padded = Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)]);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

/** The TrueType tables of the font, by tag. */
export function fontTables() {
  const codes = [...FONT_CHARACTERS].map((c) => c.codePointAt(0));
  const glyphs = [glyph(undefined), ...[...FONT_CHARACTERS].map((c) => glyph(glyphBitmap(c)))];
  const inked = glyphs.filter((g) => g.contours > 0);

  const loca = new Writer();
  let offset = 0;
  for (const g of glyphs) { loca.u32(offset); offset += g.data.length; }
  loca.u32(offset);

  const bbox = {
    xMin: Math.min(...inked.map((g) => g.xMin)), yMin: Math.min(...inked.map((g) => g.yMin)),
    xMax: Math.max(...inked.map((g) => g.xMax)), yMax: Math.max(...inked.map((g) => g.yMax)),
  };
  const head = new Writer().u16(1).u16(0).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0b1011).u16(UNITS_PER_EM)
    .u32(0).u32(CREATED).u32(0).u32(CREATED)
    .i16(bbox.xMin).i16(bbox.yMin).i16(bbox.xMax).i16(bbox.yMax)
    .u16(0).u16(CELL_H).i16(2).i16(1).i16(0);
  const hhea = new Writer().u16(1).u16(0).i16(ASCENT).i16(-DESCENT).i16(0).u16(ADVANCE)
    .i16(Math.min(...inked.map((g) => g.xMin))).i16(Math.min(...inked.map((g) => ADVANCE - g.xMax)))
    .i16(Math.max(...inked.map((g) => g.xMax))).i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0)
    .u16(glyphs.length);
  const maxp = new Writer().u32(0x00010000).u16(glyphs.length)
    .u16(Math.max(...glyphs.map((g) => g.points))).u16(Math.max(...glyphs.map((g) => g.contours)))
    .u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);
  const hmtx = new Writer();
  for (const g of glyphs) hmtx.u16(ADVANCE).i16(g.xMin);
  const os2 = new Writer().u16(4).i16(ADVANCE).u16(400).u16(5).u16(0)
    .i16(650).i16(700).i16(0).i16(140).i16(650).i16(700).i16(0).i16(480).i16(DOT).i16(3 * DOT)
    .i16(0)
    .raw([2, 0, 5, 9, 0, 0, 0, 0, 0, 0]) // PANOSE: Latin text, monospaced
    // Unicode ranges: Basic Latin, Latin-1 Supplement, Latin Extended-A, General Punctuation; Currency Symbols, Arrows.
    .u32(0x80000007).u32(0x00000022).u32(0).u32(0)
    .tag('NONE').u16(0x00c0) // regular, use typo metrics
    .u16(Math.min(...codes)).u16(Math.min(Math.max(...codes), 0xffff))
    .i16(ASCENT).i16(-DESCENT).i16(0).u16(ASCENT).u16(DESCENT)
    .u32(1).u32(0) // code page: Latin 1
    .i16(5 * DOT).i16(7 * DOT).u16(0).u16(32).u16(0);
  const post = new Writer().u32(0x00030000).u32(0).i16(-DOT).i16(DOT).u32(1).u32(0).u32(0).u32(0).u32(0);

  return {
    'OS/2': os2.buffer(), cmap: cmap(codes), glyf: Buffer.concat(glyphs.map((g) => g.data)), head: head.buffer(),
    hhea: hhea.buffer(), hmtx: hmtx.buffer(), loca: loca.buffer(), maxp: maxp.buffer(), name: name(), post: post.buffer(),
  };
}

/** The tables as a TrueType file, with checksums. */
export function ttf(tables) {
  const tags = Object.keys(tables).sort();
  const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const searchRange = 16 * 2 ** Math.floor(Math.log2(tags.length));
  const header = new Writer().u32(0x00010000).u16(tags.length).u16(searchRange)
    .u16(Math.floor(Math.log2(tags.length))).u16(tags.length * 16 - searchRange);
  let offset = 12 + tags.length * 16;
  for (const tag of tags) {
    header.tag(tag).u32(checksum(tables[tag])).u32(offset).u32(tables[tag].length);
    offset += pad(tables[tag]).length;
  }
  const font = Buffer.concat([header.buffer(), ...tags.map((tag) => pad(tables[tag]))]);
  const headOffset = 12 + tags.length * 16 + tags.slice(0, tags.indexOf('head')).reduce((n, t) => n + pad(tables[t]).length, 0);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headOffset + 8);
  return font;
}

const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];
/** Directory order of the WOFF2 file: loca right after glyf. */
const WOFF2_ORDER = ['OS/2', 'cmap', 'glyf', 'loca', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'post'];

function base128(n) {
  const bytes = [];
  do { bytes.unshift(n & 0x7f); n = Math.floor(n / 128); } while (n > 0);
  return bytes.map((b, i) => (i < bytes.length - 1 ? b | 0x80 : b));
}

/** Offset of a table in a TrueType file, from its table directory. */
function tableOffset(font, tag) {
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    if (font.toString('latin1', at, at + 4) === tag) return font.readUInt32BE(at + 8);
  }
  throw new Error(`No ${tag} table`);
}

/** WOFF2 file of the tables, without table transforms. */
export function woff2(tables) {
  const font = ttf(tables); // fills in head.checkSumAdjustment
  const head = Buffer.from(tables.head);
  head.writeUInt32BE(font.readUInt32BE(tableOffset(font, 'head') + 8), 8);
  const data = { ...tables, head };
  const directory = new Writer();
  for (const tag of WOFF2_ORDER) {
    const nullTransform = tag === 'glyf' || tag === 'loca' ? 3 : 0;
    directory.u8(WOFF2_TAGS.indexOf(tag) | (nullTransform << 6)).raw(base128(data[tag].length));
  }
  const stream = brotliCompressSync(Buffer.concat(WOFF2_ORDER.map((tag) => data[tag])), {
    params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  const dir = directory.buffer();
  const unpadded = 48 + dir.length + stream.length;
  const length = unpadded + ((4 - (unpadded % 4)) % 4);
  const header = new Writer().tag('wOF2').u32(0x00010000).u32(length).u16(WOFF2_ORDER.length).u16(0)
    .u32(font.length).u32(stream.length).u16(1).u16(0).u32(0).u32(0).u32(0).u32(0).u32(0);
  return Buffer.concat([header.buffer(), dir, stream, Buffer.alloc(length - unpadded)]);
}

/** The tables stored in a WOFF2 file written by woff2(), by tag. */
export function woff2Tables(file) {
  const count = file.readUInt16BE(12);
  const compressedSize = file.readUInt32BE(20);
  let at = 48;
  const entries = [];
  for (let i = 0; i < count; i++) {
    const tag = WOFF2_TAGS[file[at++] & 0x3f];
    let length = 0, byte;
    do { byte = file[at++]; length = length * 128 + (byte & 0x7f); } while (byte & 0x80);
    entries.push([tag, length]);
  }
  const stream = brotliDecompressSync(file.subarray(at, at + compressedSize));
  const tables = {};
  let offset = 0;
  for (const [tag, length] of entries) { tables[tag] = stream.subarray(offset, offset + length); offset += length; }
  return tables;
}

export function fontFace() {
  const data = woff2(fontTables()).toString('base64');
  return [
    `${CSS_START}: 5 × 7 glyphs in the 8 × 10 cell, SIL Open Font License 1.1 (OFL.txt).`,
    '   Generated by scripts/font.mjs from src/core/font.ts: do not edit, run npm run font. */',
    '@font-face {',
    `  font-family: "${FONT_FAMILY}";`,
    '  font-style: normal;',
    '  font-weight: 400;',
    '  font-display: block;',
    `  src: url("data:font/woff2;base64,${data}") format("woff2");`,
    '}',
    CSS_END,
  ].join('\n');
}

/** The generated block of videotex.css, or null when the file has none. */
export function embeddedFontFace(css) {
  const start = css.indexOf(CSS_START);
  const end = css.indexOf(CSS_END);
  return start < 0 || end < start ? null : css.slice(start, end + CSS_END.length);
}

/** Whether the font in videotex.css has the same tables as the glyphs give (Brotli output may vary). */
export function embeddedFontIsCurrent(css) {
  const block = embeddedFontFace(css);
  const data = block?.match(/base64,([A-Za-z0-9+/=]+)/)?.[1];
  if (!data) return false;
  const embedded = woff2Tables(Buffer.from(data, 'base64'));
  const expected = fontTables();
  expected.head = woff2Tables(woff2(expected)).head;
  return Object.keys(expected).length === Object.keys(embedded).length
    && Object.entries(expected).every(([tag, bytes]) => embedded[tag]?.equals(bytes));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const css = readFileSync(CSS_FILE, 'utf8');
  if (process.argv.includes('--check')) {
    if (!embeddedFontIsCurrent(css)) {
      console.error('The font in src/styles/videotex.css is out of date: run npm run font.');
      process.exit(1);
    }
    console.log('The font in src/styles/videotex.css is up to date.');
  } else {
    const block = embeddedFontFace(css);
    if (!block) throw new Error(`src/styles/videotex.css has no "${CSS_START}" block`);
    writeFileSync(CSS_FILE, css.replace(block, fontFace()));
    console.log(`Wrote the font (${FONT_CHARACTERS.length} characters) into src/styles/videotex.css.`);
  }
}
