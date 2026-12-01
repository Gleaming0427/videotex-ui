// Reads Videotex streams with the Minitel emulator of MiEdit (https://github.com/Zigazou/miedit) and
// compares what it draws, cell by cell, with decodeVideotex. Roadmap step 14: an exported page reads
// back identically in MiEdit.
//
//   npm run build
//   node scripts/check-miedit.mjs <MiEdit checkout> [file.vdt ...]
//
// Without files, it checks pages made here with encodeVideotex: one per feature, then random pages
// (RANDOM_PAGES of each kind, 300 by default).
// Needs Chrome or Chromium: CHROME_PATH, as for scripts/record-demo.mjs.
//
// What is compared, for each cell: the character or the mosaic, the colors once inversion is applied,
// underline (disjoint for mosaics), blinking, and for double sizes which part of which character
// (part 0,0 is the bottom left). Underline is drawn under the bottom half of a character only, as both
// renderers do, so it is not compared on top halves. Row 0, columns 37 to 40 are left out: they belong
// to the terminal (STUM 1B, part 1, ch. 3, "La rangée 00"), and MiEdit, like a Minitel, draws its
// status letter there.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { COLS, PageBuilder, ROWS, decodeVideotex, displayedColors, encodeVideotex, sizeSpan } from '../dist/videotex-ui.js';

const [mieditDir, ...files] = process.argv.slice(2);
if (!mieditDir) {
  console.error('Usage: node scripts/check-miedit.mjs <MiEdit checkout> [file.vdt ...]');
  process.exit(2);
}
const miedit = resolve(mieditDir);
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Cells, described the same way on both sides

/** The anchor (bottom-left cell) of the double-size character covering (row, col), if any. */
function anchorOf(page, row, col) {
  for (const [dr, dc] of [[1, 0], [0, -1], [1, -1]]) {
    const cell = page.cells[row + dr]?.[col + dc];
    if (!cell || cell.covered || cell.set !== 'G0') continue;
    const { width, height } = sizeSpan(cell.size);
    if (dc === -1 && width !== 2) continue;
    if (dr === 1 && height !== 2) continue;
    return { cell, row: row + dr, col: col + dc };
  }
  return null;
}

/** A space of any size only shows its background, and its underline under the bottom half. */
function glyph(char, fg, bg, underline, blink, width, height, partX, partY) {
  if (char === ' ') return `space bg ${bg}${underline && partY === 0 ? ` underline ${fg}` : ''}`;
  const size = width === 1 && height === 1 ? '' : ` ${width}x${height} part ${partX},${partY}`;
  return `"${char}" fg ${fg} bg ${bg}${underline && partY === 0 ? ' underline' : ''}${blink ? ' blink' : ''}${size}`;
}

/** What a cell of our page shows. */
function describeOurs(page, row, col) {
  const cell = page.cells[row][col];
  const { fg, bg } = displayedColors(cell);
  if (cell.covered) {
    const anchor = anchorOf(page, row, col);
    if (!anchor) return `space bg ${bg}`;
    const a = anchor.cell;
    const { width, height } = sizeSpan(a.size);
    const colors = displayedColors(a);
    return glyph(a.char, colors.fg, bg, a.underline, a.blink, width, height, col - anchor.col, anchor.row - row);
  }
  if (cell.set === 'G1') return `mosaic ${cell.mask} fg ${fg} bg ${bg}${cell.underline ? ' disjoint' : ''}${cell.blink ? ' blink' : ''}`;
  const { width, height } = sizeSpan(cell.size);
  if (cell.char === ' ' && width === 1 && height === 1) return `space bg ${bg}${cell.underline ? ` underline ${fg}` : ''}`;
  return glyph(cell.char, fg, bg, cell.underline, cell.blink, width, height, 0, 0);
}

/**
 * Why a cell differs, when the reason is known. Cells of these kinds are counted, not failed:
 * - MiEdit ignores every size on row 0, while the STUM ignores only double height and double size there
 *   (STUM 1B, part 2, ch. 2, §1.2.4.2);
 * - a Minitel, like MiEdit, keeps showing half of a double-size character once its other half is written
 *   over by another double size; a Page has no way to hold that half, so decodeVideotex leaves it blank;
 * - the top half of an inverse double height takes the background of its own row, which can differ from
 *   the row below; videotex-ui draws the whole character in the colors of its bottom half.
 */
function knownReason(page, row, col, ours, theirs) {
  if (row === 0 && page.cells[0].slice(0, col + 1).some((cell) => !cell.covered && sizeSpan(cell.size).width === 2)) {
    return 'double width on row 0, which MiEdit ignores';
  }
  const cell = page.cells[row][col];
  if (!cell.covered) return null;
  const anchor = anchorOf(page, row, col);
  if (!anchor) return 'half of a double size whose other half was written over';
  const fg = (text) => text.replace(/^(".*?") fg \d/, '$1');
  if (anchor.cell.inverse && anchor.row !== row && fg(ours) === fg(theirs)) {
    return 'top half of an inverse double height, in the colors of the row above';
  }
  return null;
}

// MiEdit, in the browser

/** Scripts of minitel-viewer.html, without the viewer application. */
const SCRIPTS = [
  'library/generichelper/generichelper.js',
  'library/query-parameters/query-parameters.js',
  'library/finite-stack/finite-stack.js',
  'library/lz-string/lz-string.js',
  'library/settings-suite/settings-suite.js',
  'library/minitel/constant.js',
  'library/minitel/text-grid.js',
  'library/minitel/char-size.js',
  'library/minitel/elements.js',
  'library/minitel/protocol.js',
  'library/minitel/stream.js',
  'library/minitel/font-sprite.js',
  'library/minitel/page-cell.js',
  'library/minitel/vram.js',
  'library/minitel/vdu-cursor.js',
  'library/minitel/vdu.js',
  'library/minitel/decoder.js',
  'library/minitel/minitel-emulator.js',
];

const HARNESS = `<!doctype html><meta charset="utf-8"><title>MiEdit check</title>
<x-minitel data-speed="0" data-color="true"><canvas data-minitel="screen"></canvas></x-minitel>
${SCRIPTS.map((src) => `<script src="${src}"></script>`).join('\n')}`;

/** Runs in the page: draws a stream with MiEdit and describes each cell the way describeOurs does. */
function readWithMiedit(bytes) {
  // Codes MiEdit's decoder prints for the G2 characters it knows (library/minitel/constant.js, "g2" states).
  const G2 = {
    0x01: 'Â', 0x02: 'É', 0x03: '£', 0x04: 'â', 0x05: 'Ç', 0x06: 'Ë', 0x07: 'À', 0x08: 'ù', 0x09: 'È', 0x0a: 'Œ',
    0x0b: 'Ê', 0x0c: '←', 0x0d: 'î', 0x0e: '→', 0x0f: '↓', 0x10: '°', 0x11: '±', 0x12: 'é', 0x13: 'ë', 0x14: 'ï',
    0x15: 'ç', 0x16: 'û', 0x17: 'à', 0x18: '÷', 0x19: 'è', 0x1a: 'œ', 0x1b: 'ê', 0x1c: '¼', 0x1d: '½', 0x1e: '¾',
    0x1f: 'ô',
  };
  // Codes of the G0 set the Minitel draws differently from ASCII (STUM 1B, as in src/core/videotex.ts).
  const G0 = { 0x5e: '↑', 0x60: '─', 0x7b: '▏', 0x7c: '│', 0x7d: '▕', 0x7e: '‾', 0x7f: '█' };
  const charOf = (value) => G2[value] ?? G0[value] ?? String.fromCharCode(value);
  const glyph = (char, fg, bg, underline, blink, width, height, partX, partY) => {
    if (char === ' ') return `space bg ${bg}${underline && partY === 0 ? ` underline ${fg}` : ''}`;
    const size = width === 1 && height === 1 ? '' : ` ${width}x${height} part ${partX},${partY}`;
    return `"${char}" fg ${fg} bg ${bg}${underline && partY === 0 ? ' underline' : ''}${blink ? ' blink' : ''}${size}`;
  };
  const describe = (cell, front, back, mask, underline) => {
    if (mask) return 'masked';
    if (cell instanceof Minitel.MosaicCell) {
      // printG1Char moves 0x20-0x5F up by 0x20 and separated mosaics down by 0x40.
      const code = cell.value + (cell.separated ? 0x40 : 0);
      const g1 = code === 0x7f ? 0x5f : code >= 0x60 ? code : code - 0x20;
      const bits = g1 === 0x5f ? 63 : (g1 & 0x1f) | ((g1 & 0x40) >> 1);
      return `mosaic ${bits} fg ${front} bg ${back}${cell.separated ? ' disjoint' : ''}${cell.blink ? ' blink' : ''}`;
    }
    const delimiter = cell instanceof Minitel.DelimiterCell;
    const char = delimiter ? ' ' : charOf(cell.value);
    const { width, height } = cell.mult;
    // MiEdit counts parts from the top (font-sprite.js, writeChar): turn them to count from the bottom.
    const part = delimiter ? { x: 0, y: 0 } : { x: cell.part.x, y: height - 1 - cell.part.y };
    if (char === ' ' && width === 1 && height === 1) return `space bg ${back}${underline ? ` underline ${front}` : ''}`;
    return glyph(char, front, back, underline, !delimiter && cell.blink, width, height, part.x, part.y);
  };

  const emulator = window.emulator;
  const vdu = emulator.vdu;
  const cells = [];
  const draw = vdu.drawCharacter;
  vdu.drawCharacter = function (x, y, cell, front, back, mask, blink, underline) {
    cells[(y / this.char.height) * 40 + x / this.char.width] = describe(cell, front, back, mask, underline);
    return draw.call(this, x, y, cell, front, back, mask, blink, underline);
  };
  emulator.directSend(bytes);
  vdu.changed.fill(true);
  vdu.render();
  vdu.drawCharacter = draw;
  return cells;
}

// Pages to check

function feature(name, write) {
  const b = new PageBuilder();
  write(b);
  return { name, page: b.build() };
}

const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

/** Characters both MiEdit and a Minitel 1B draw: ASCII, the line drawing of G0, and the G2 that MiEdit knows. */
const COMMON = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,;:!?\'"()[]+-*/=%&<>@#$_─│▏▕‾↑àâéèêëîïôùûç£°±←→↓÷¼½¾Œœ';

const FEATURES = [
  feature('text on every background', (b) => {
    NAMES.forEach((bg, i) => {
      b.moveTo(2 + i * 2, 0);
      NAMES.forEach((fg) => b.print(` ${fg.slice(0, 3)}`, { fg, bg }));
    });
  }),
  feature('inverse, underline, blinking', (b) => {
    b.moveTo(2, 1).print('inverse', { inverse: true, fg: 'yellow', bg: 'blue' }).print(' plain ');
    b.moveTo(4, 1).print('under lined', { underline: true, fg: 'cyan' }).print(' plain');
    b.moveTo(6, 1).print('blinks', { blink: true, fg: 'red' }).print(' still');
    b.moveTo(8, 1).print('all three', { inverse: true, underline: true, blink: true, fg: 'green', bg: 'magenta' });
    b.moveTo(10, 3).print(' ', { underline: true }).print('x', { bg: 'red', underline: true }).print('  y', { bg: 'blue' });
  }),
  feature('64 mosaics, normal and disjoint', (b) => {
    for (let mask = 0; mask < 64; mask++) {
      b.moveTo(2 + Math.floor(mask / 32) * 2, mask % 32).mosaic(mask, { fg: NAMES[1 + (mask % 7)], bg: NAMES[mask % 3] });
      b.moveTo(8 + Math.floor(mask / 32) * 2, mask % 32).mosaic(mask, { fg: 'yellow', bg: 'blue', underline: true });
    }
    b.moveTo(14, 0).mosaic([63, 63, 63], { fg: 'white', blink: true }).print('text after', { fg: 'cyan' });
  }),
  feature('double sizes', (b) => {
    b.moveTo(3, 1).print('HEIGHT', { size: 'double-height', fg: 'yellow' });
    b.moveTo(6, 1).print('WIDTH', { size: 'double-width', fg: 'green', bg: 'blue' });
    b.moveTo(9, 1).print('SIZE', { size: 'double-size', fg: 'cyan' });
    b.moveTo(12, 0).print('mix ', { fg: 'white' }).print('Ab', { size: 'double-size', fg: 'red', bg: 'white' }).print(' end');
    b.moveTo(15, 30).print('EDGE', { size: 'double-width' });
    b.moveTo(1, 5).print('row1', { size: 'double-size' });
  }),
  feature('inverse double sizes on a band', (b) => {
    b.fill(2, 0, 2, 40, { bg: 'blue' });
    b.moveTo(3, 2).print('INVERSE', { size: 'double-height', inverse: true, fg: 'yellow', bg: 'blue' });
    b.moveTo(3, 12).print('BIG', { size: 'double-size', inverse: true, fg: 'white', bg: 'blue' });
  }),
  feature('accents, symbols and line drawing', (b) => {
    b.moveTo(2, 1).print('àâéèêëîïôùûç', { fg: 'yellow' });
    b.moveTo(4, 1).print('£ ° ± ← → ↓ ÷ ¼ ½ ¾ Œ œ $ #', { fg: 'cyan' });
    b.moveTo(6, 1).print('─│▏▕‾↑', { fg: 'green' });
    b.moveTo(8, 1).print('Sommaire Répétition Envoi', { fg: 'white', bg: 'blue' });
  }),
  feature('service row', (b) => {
    b.moveTo(0, 1).print('SERVICE', { fg: 'cyan' }).print(' Message ', { fg: 'yellow', bg: 'red' });
    b.moveTo(0, 30).print('0,00 F', { fg: 'green' });
    b.moveTo(1, 0).print('first page row');
  }),
];

/** Minitel 1B characters missing from MiEdit's G2 table: it draws a low bar instead. */
const MINITEL_ONLY = feature('G2 characters MiEdit lacks', (b) => b.moveTo(2, 1).print('§ ß ä ö ü'));

/** Seeded random numbers (mulberry32), so a failure can be run again. */
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function randomPage(seed, sizes) {
  const next = random(seed);
  const pick = (list) => list[Math.floor(next() * list.length)];
  const chance = (p) => next() < p;
  const b = new PageBuilder();
  for (let i = 0; i < 40; i++) {
    const row = chance(0.05) ? 0 : 1 + Math.floor(next() * 24);
    b.moveTo(row, Math.floor(next() * COLS));
    const attrs = { fg: pick(NAMES), bg: pick(NAMES), blink: chance(0.1) };
    if (chance(0.3)) {
      b.mosaic(Array.from({ length: 1 + Math.floor(next() * 10) }, () => Math.floor(next() * 64)), { ...attrs, underline: chance(0.2) });
    } else {
      const text = Array.from({ length: 1 + Math.floor(next() * 12) }, () => pick([...COMMON])).join('');
      const size = sizes && chance(0.25) ? pick(['double-height', 'double-width', 'double-size']) : 'normal';
      b.print(text, { ...attrs, inverse: chance(0.1), underline: chance(0.15), size });
    }
  }
  return b.build();
}

/** Random pages of each kind (without, then with double sizes). */
const RANDOM_PAGES = Number(process.env.RANDOM_PAGES ?? 300);
const cases = [];
if (files.length > 0) {
  for (const file of files) cases.push({ name: file, bytes: [...readFileSync(file)] });
} else {
  for (const { name, page } of [...FEATURES, MINITEL_ONLY]) cases.push({ name, bytes: [...encodeVideotex(page)] });
  for (let i = 0; i < RANDOM_PAGES; i++) cases.push({ name: `random page ${i}`, bytes: [...encodeVideotex(randomPage(i, false))] });
  for (let i = 0; i < RANDOM_PAGES; i++) {
    cases.push({ name: `random page with double sizes ${i}`, bytes: [...encodeVideotex(randomPage(1000 + i, true))] });
  }
}

// Run

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(HARNESS);
  try {
    const body = readFileSync(join(miedit, path));
    const types = { '.js': 'text/javascript', '.png': 'image/png', '.mp3': 'audio/mpeg' };
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
let failed = 0;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
  await page.evaluate(() => {
    window.emulator = new Minitel.Emulator(document.querySelector('x-minitel'), true, 0);
  });
  await page.waitForFunction(() => Object.values(window.emulator.vdu.font).every((font) => font.isReady));

  const differences = new Map();
  const known = new Map();
  for (const { name, bytes } of cases) {
    const ours = decodeVideotex(Uint8Array.from(bytes));
    const theirs = await page.evaluate(readWithMiedit, bytes);
    const cells = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (row === 0 && col >= 36) continue;
        const a = describeOurs(ours, row, col);
        const b = theirs[row * COLS + col];
        if (a === b) continue;
        const reason = name === MINITEL_ONLY.name ? null : knownReason(ours, row, col, a, b);
        if (reason) known.set(reason, (known.get(reason) ?? 0) + 1);
        else cells.push({ row, col, ours: a, miedit: b });
      }
    }
    if (cells.length > 0) differences.set(name, cells);
  }

  const lacking = differences.get(MINITEL_ONLY.name);
  for (const [name, cells] of differences) {
    if (name === MINITEL_ONLY.name) continue;
    failed += 1;
    console.log(`✗ ${name}: ${cells.length} cell(s) differ`);
    for (const cell of cells.slice(0, 6)) console.log(`    row ${cell.row}, col ${cell.col}: ours ${cell.ours} | MiEdit ${cell.miedit}`);
  }
  if (files.length === 0) {
    console.log(`${cases.length - 1 - failed} of ${cases.length - 1} streams draw the same in MiEdit (row 0, columns 37 to 40 left out).`);
    console.log(`Known gap: MiEdit draws ${lacking?.length ?? 0} cell(s) differently on "${MINITEL_ONLY.name}":`);
    for (const cell of lacking ?? []) console.log(`    col ${cell.col}: ours ${cell.ours} | MiEdit ${cell.miedit}`);
  } else {
    console.log(`${cases.length - failed} of ${cases.length} files draw the same in MiEdit (row 0, columns 37 to 40 left out).`);
  }
  for (const [reason, count] of known) console.log(`Known difference, ${count} cell(s): ${reason}.`);
  if (errors.length > 0) console.log('Page errors:', errors);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed > 0 ? 1 : 0);
