import { describe, expect, it } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import type { Cell } from '../src/core/cell';
import { SIXEL_FULL } from '../src/core/mosaic';
import { pageToText, type Page } from '../src/core/page';
import { decodeVideotex, encodeVideotex, videotexMismatches } from '../src/core/videotex';

// Control codes, as named in the STUM 1B.
const [BS, LF, CR, FF, SO, SI, REP, SS2, ESC, US, SP] = [0x08, 0x0a, 0x0d, 0x0c, 0x0e, 0x0f, 0x12, 0x19, 0x1b, 0x1f, 0x20];
const CSI = [ESC, 0x5b];

const bytes = (...parts: (number | string | number[])[]) =>
  Uint8Array.from(parts.flatMap((part) => (typeof part === 'number' ? [part] : typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part)));
const at = (page: Page, row: number, col: number): Cell => page.cells[row]![col]!;
const text = (page: Page, row: number) => pageToText(page).split('\n')[row] ?? '';

describe('decodeVideotex: examples of the STUM 1B', () => {
  it('positions the cursor with US: A in column 25 of row 05 (§1.2.5.3)', () => {
    const page = decodeVideotex(bytes(US, 0x45, 0x59, 'A'));
    expect(at(page, 5, 24).char).toBe('A');
  });

  it('positions the cursor with CSI row ; column H (§1.2.5.3)', () => {
    const page = decodeVideotex(bytes(FF, CSI, 0x35, 0x3b, 0x32, 0x35, 0x48, 'A'));
    expect(at(page, 5, 24).char).toBe('A');
  });

  it('repeats the last character: 0x20, REP 0x4A gives 11 spaces (§1.2.6.1)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, 'X', REP, 0x4a, 'Y'));
    expect(text(page, 1)).toBe(`${'X'.repeat(11)}Y`);
  });

  it('repeats an accented letter: SS2 0x41 0x65, REP 0x4A gives 11 è (§1.2.6.1)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SS2, 0x41, 0x65, REP, 0x4a));
    expect(text(page, 1)).toBe('è'.repeat(11));
  });

  it('repeats mosaics with the current attributes: 1 green, 10 red, 12 green blocks (§1.2.6.1)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SO, ESC, 0x42, 0x5f, ESC, 0x41, REP, 0x4a, ESC, 0x42, REP, 0x4c));
    const colors = page.cells[1]!.slice(0, 23).map((cell) => (cell.set === 'G1' && cell.mask === SIXEL_FULL ? cell.fg : -1));
    expect(colors).toEqual([2, ...Array(10).fill(1), ...Array(12).fill(2)]);
  });

  it('writes é as SS2 0x42 0x65, and œ, Œ and £ from G2 (§1.2.3.2)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SS2, 0x42, 0x65, SS2, 0x7a, SS2, 0x6a, SS2, 0x23));
    expect(text(page, 1)).toBe('éœŒ£');
  });

  it('shows the letter alone when the Minitel has no accented form, and a low bar for an unknown G2 code', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SS2, 0x42, 0x45, SS2, 0x55));
    expect(text(page, 1)).toBe('E_');
  });

  it('makes only the first space after a zone attribute a delimiter: ESC 0x53 0x20 0x20 (§1.2.4.3)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, 'A', ESC, 0x53, SP, SP, 'B'));
    expect([0, 1, 2, 3].map((col) => at(page, 1, col).bg)).toEqual([0, 3, 3, 3]);
  });
});

describe('decodeVideotex: zone attributes', () => {
  it('applies a background change from the next delimiter only', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, ESC, 0x54, 'AB', SP, 'CD'));
    expect([0, 1, 2, 3, 4].map((col) => at(page, 1, col).bg)).toEqual([0, 0, 4, 4, 4]);
  });

  it('underlines text of the zone, but not the delimiter; a mosaic ends it', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, ESC, 0x5a, SP, 'AB', SO, 0x7f, SI, 'C'));
    expect([0, 1, 2, 4].map((col) => at(page, 1, col).underline)).toEqual([false, true, true, false]);
  });

  it('lets a mosaic take the new background and pass it to the text that follows', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SO, ESC, 0x54, 0x7f, SI, 'A'));
    expect(at(page, 1, 0)).toMatchObject({ set: 'G1', bg: 4 });
    expect(at(page, 1, 1)).toMatchObject({ char: 'A', bg: 4 });
  });

  it('hides masked zones until the whole screen is revealed (§1.2.4.4)', () => {
    const hidden = decodeVideotex(bytes(US, 0x41, 0x41, ESC, 0x58, SP, 'SECRET'));
    expect(text(hidden, 1).trim()).toBe('');
    const shown = decodeVideotex(bytes(US, 0x41, 0x41, ESC, 0x58, SP, 'SECRET', ESC, 0x23, SP, 0x5f));
    expect(text(shown, 1).trim()).toBe('SECRET');
  });

  it('makes disjoint mosaics with lining in G1, and stops them with SI', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SO, ESC, 0x5a, 0x7f, SI, SO, 0x7f));
    expect([at(page, 1, 0).underline, at(page, 1, 1).underline]).toEqual([true, false]);
  });

  // "Le logiciel des Minitel ne relit pas la mémoire de page" (§1.2.4.3): a delimiter takes the zone
  // attributes the terminal last received, not those of the zone to its left.
  it('gives a delimiter written after BS the attributes last received, not those on its left', () => {
    // Green mosaics, a black delimiter in column 3, then BS and a delimiter that only stops underlining.
    const page = decodeVideotex(bytes(US, 0x41, 0x41, SO, ESC, 0x52, 0x7f, 0x7f, 0x7f, SI, ESC, 0x50, SP, BS, ESC, 0x59, SP, 'AB'));
    expect([2, 3, 4, 5].map((col) => at(page, 1, col).bg)).toEqual([2, 0, 0, 0]);
  });

  it('resets the zone attributes on US: a delimiter after it starts from black (§1.2.5.3)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, ESC, 0x54, SP, 'ABCDEF', US, 0x41, 0x44, ESC, 0x5a, SP, 'X'));
    expect([1, 2].map((col) => at(page, 1, col).bg)).toEqual([4, 4]);
    expect(at(page, 1, 3)).toMatchObject({ char: ' ', bg: 0 });
    expect(at(page, 1, 4)).toMatchObject({ char: 'X', bg: 0, underline: true });
  });

  it('writes a double-height delimiter on the row above too, where it starts the same zone (§1.2.4.3, note 2)', () => {
    const page = decodeVideotex(bytes(US, 0x45, 0x41, 'abcdef', US, 0x46, 0x42, ESC, 0x4d, ESC, 0x51, SP, 'HI'));
    expect(at(page, 5, 0)).toMatchObject({ char: 'a', bg: 0 });
    expect([1, 2, 3].map((col) => at(page, 5, col)).every((cell) => cell.covered && cell.bg === 1)).toBe(true);
    // The rest of row 5 is in the zone the copy of the delimiter starts.
    expect([at(page, 5, 4), at(page, 5, 5)]).toMatchObject([{ char: 'e', bg: 1 }, { char: 'f', bg: 1 }]);
  });
});

describe('decodeVideotex: cursor and sizes', () => {
  it('draws double height from the bottom and ignores it on rows 0 and 1 (§1.2.4.2)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, ESC, 0x4d, 'A', US, 0x45, 0x41, ESC, 0x4d, 'B'));
    expect(at(page, 1, 0).size).toBe('normal');
    expect(at(page, 5, 0)).toMatchObject({ char: 'B', size: 'double-height' });
    expect(at(page, 4, 0).covered).toBe(true);
  });

  it('wraps the 41st character to the next row, but keeps row 0 in column 40 (§1.2.5.3)', () => {
    const page = decodeVideotex(bytes(US, 0x41, 0x41, 'x'.repeat(40), 'Y', US, 0x40, 0x41, 'z'.repeat(40), 'W'));
    expect(at(page, 2, 0).char).toBe('Y');
    expect(at(page, 0, 39).char).toBe('W');
  });

  it('goes back from row 0 with LF, with the attributes it had (§1.2.5.4)', () => {
    const page = decodeVideotex(bytes(US, 0x43, 0x41, ESC, 0x41, 'A', US, 0x40, 0x41, 'S', LF, 'B'));
    expect(at(page, 0, 0).char).toBe('S');
    expect(at(page, 3, 1)).toMatchObject({ char: 'B', fg: 1 });
  });

  it('moves with BS and CR, and clears rows 1 to 24 with FF', () => {
    const page = decodeVideotex(bytes(US, 0x40, 0x41, 'S', US, 0x41, 0x41, 'ABC', BS, 'X', CR, 'Y', US, 0x42, 0x41, 'Z'));
    expect(text(page, 1)).toBe('YBX');
    expect(text(decodeVideotex(bytes(US, 0x40, 0x41, 'S', US, 0x41, 0x41, 'ABC', FF)), 1)).toBe('');
    expect(text(decodeVideotex(bytes(US, 0x40, 0x41, 'S', FF)), 0)).toBe('S');
  });

  it('ignores NUL inside sequences, strips the parity bit, and resynchronises on a C0 code (§1.2.8)', () => {
    expect(at(decodeVideotex(bytes(US, 0, 0x45, 0x59, 'A')), 5, 24).char).toBe('A');
    expect(at(decodeVideotex(bytes(US, 0x41, 0x41, 0xc1)), 1, 0).char).toBe('A');
    expect(text(decodeVideotex(bytes(US, 0x41, 0x41, 'AB', US, 0x45, CR, 'C')), 1)).toBe('CB');
  });

  it('reads the Minitel G0 codes that differ from ASCII as an arrow and line drawing', () => {
    expect(text(decodeVideotex(bytes(US, 0x41, 0x41, 0x5e, 0x60, 0x7b, 0x7c, 0x7d, 0x7e)), 1)).toBe('↑─▏│▕‾');
  });

  it('skips protocol sequences (PRO1, PRO2, PRO3)', () => {
    expect(text(decodeVideotex(bytes(ESC, 0x39, 0x41, ESC, 0x3a, 0x41, 0x42, ESC, 0x3b, 0x41, 0x42, 0x43, 'OK')), 1)).toBe('OK');
  });
});

describe('encodeVideotex', () => {
  const page = new PageBuilder()
    .fill(2, 0, 3, 40, { bg: 'blue' })
    .moveTo(4, 2)
    .print('DOUBLE SIZE', { fg: 'yellow', bg: 'blue', size: 'double-size' })
    .moveTo(6, 2)
    .print('Crème brûlée, œufs: £3 ', { fg: 'cyan' })
    .print(' Envoi ', { inverse: true })
    .moveTo(8, 2)
    .print('Underlined', { underline: true })
    .print(' blinking', { blink: true })
    .moveTo(10, 0)
    .mosaic([SIXEL_FULL, 0b010101, 0b101010, SIXEL_FULL], { fg: 'red', bg: 'green', underline: true })
    .mosaic(Array(30).fill(SIXEL_FULL), { fg: 'magenta' })
    .moveTo(12, 1)
    .print(' Wide ', { size: 'double-width', bg: 'red' })
    .build();

  it('writes a page that a Minitel draws the same, cell for cell', () => {
    expect(videotexMismatches(page)).toEqual([]);
    expect(pageToText(decodeVideotex(encodeVideotex(page)))).toBe(pageToText(page));
  });

  it('starts with FF, uses US for each row and REP for repeats', () => {
    const stream = encodeVideotex(page);
    expect(stream[0]).toBe(FF);
    expect([...stream].filter((b) => b === US).length).toBeGreaterThan(5);
    expect(stream.includes(REP)).toBe(true);
    expect(stream.length).toBeLessThan(400);
  });

  it('reports the cells a Minitel cannot show exactly', () => {
    // A background change on text at column 1 has no room for a delimiter; { is not in the Minitel sets.
    const odd = new PageBuilder().moveTo(3, 0).print('AB', { bg: 'blue' }).moveTo(5, 0).print('{').build();
    expect(videotexMismatches(odd)).toEqual([
      { row: 3, col: 0 },
      { row: 3, col: 1 },
      { row: 5, col: 0 },
    ]);
    expect(text(decodeVideotex(encodeVideotex(odd)), 5)).toBe('_');
  });

  it('states every zone attribute of a delimiter written back over a space', () => {
    // A black space after green mosaics, then green text: the delimiter goes back onto the space, and must
    // say green again, as the terminal last received black.
    const page = new PageBuilder()
      .moveTo(1, 0)
      .mosaic([SIXEL_FULL, SIXEL_FULL], { bg: 'green' })
      .print(' ')
      .print('N4', { fg: 'green', bg: 'green' })
      .build();
    const stream = [...encodeVideotex(page)];
    // Back onto the space, then green although the zone on the left is green already.
    const back = stream.indexOf(BS);
    expect(stream.slice(back, back + 3)).toEqual([BS, ESC, 0x52]);
    const decoded = decodeVideotex(Uint8Array.from(stream));
    expect([3, 4].map((col) => at(decoded, 1, col).bg)).toEqual([2, 2]);
    expect(videotexMismatches(page)).toEqual([{ row: 1, col: 2 }]);
  });

  it('moves the delimiter onto the space before coloured text', () => {
    const shifted = new PageBuilder().moveTo(3, 4).print('Blue', { bg: 'blue' }).build();
    // The space before the word takes the new background: the only difference.
    expect(videotexMismatches(shifted)).toEqual([{ row: 3, col: 3 }]);
  });
});
