import { describe, expect, it } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import { cropPage } from '../src/core/page';
import {
  bigTextMasks,
  bigTextRegion,
  dividerRegion,
  fieldRegion,
  frameRegion,
  keyHintRegion,
  menuItemRegion,
  progressPercent,
  progressRegion,
  progressSteps,
  statusRegion,
  tableRegion,
  tableWidth,
  textAreaRegion,
  titleRegion,
} from '../src/core/regions';
import { glyphBitmap } from '../src/core/font';
import { bitmapToMasks, SIXEL_FULL, SIXEL_LEFT } from '../src/core/mosaic';
import type { Cell } from '../src/core/cell';

const text = (cells: readonly (readonly (Cell | null)[])[]) =>
  cells.map((row) => row.map((c) => (c === null ? '·' : c.covered ? '+' : c.set === 'G1' ? '#' : c.char)).join(''));

describe('cropPage', () => {
  it('cuts a rectangle and clips it to the screen', () => {
    const page = new PageBuilder().moveTo(24, 38).print('AB').build();
    expect(text(cropPage(page, 24, 38, 5, 5))).toEqual(['AB']);
  });

  it('leaves out the cells keep() refuses', () => {
    const page = new PageBuilder().moveTo(1, 0).print('ABC').build();
    expect(text(cropPage(page, 1, 0, 1, 3, (_, col) => col !== 1))).toEqual(['A·C']);
  });
});

describe('titleRegion', () => {
  it('covers the row above for double size', () => {
    const region = titleRegion('HI', 3, 2, { fg: 'yellow' });
    expect(region.top).toBe(2);
    expect(region.left).toBe(2);
    expect(text(region.cells)).toEqual(['++++', 'H+I+']);
  });

  it('keeps one row for normal size and on row 1', () => {
    expect(titleRegion('HI', 5, 0, { size: 'normal' }).cells).toHaveLength(1);
    const onRowOne = titleRegion('HI', 1, 0);
    expect(onRowOne.top).toBe(1);
    expect(text(onRowOne.cells)).toEqual(['HI']);
  });

  it('is cut at the right edge', () => {
    expect(titleRegion('HELLO', 3, 36).cells[0]).toHaveLength(4);
  });
});

describe('statusRegion', () => {
  it('fills columns 1 to 36 of row 0 with the name, a centered message and the right part', () => {
    const [row] = text(statusRegion({ left: 'SERVICE', message: 'Hello', right: '1/4' }).cells);
    expect(row).toHaveLength(36);
    expect(row!.slice(1, 8)).toBe('SERVICE');
    expect(row!.slice(17, 22)).toBe('Hello');
    expect(row!.slice(33, 36)).toBe('1/4');
  });

  it('keeps a blank column between the message and the texts around it', () => {
    const [row] = text(statusRegion({ left: 'VIDEOTEX-UI', message: 'Type 1 to 5', right: '0.00 F/min' }).cells);
    expect(row).toBe(' VIDEOTEX-UI  Type 1 to 5 0.00 F/min');
  });

  it('leaves columns 37 to 40 to the terminal, even for long texts', () => {
    const long = statusRegion({ message: 'A message much longer than the thirty-six columns' });
    expect(long.cells[0]).toHaveLength(36);
    expect(text(long.cells)[0]).toBe('A message much longer than the thirt');
    // Without room, the message stays whole and covers the right part.
    const [row] = text(statusRegion({ left: 'VIDEOTEX-UI', message: 'Trains selected', right: '0.00 F/min' }).cells);
    expect(row!.slice(13, 28)).toBe('Trains selected');
  });
});

describe('fieldRegion', () => {
  it('shows the value, then dots, with the cursor underlined and blinking', () => {
    const region = fieldRegion('12', 4, 23, 15, { cursor: 2 });
    expect(text(region.cells)).toEqual(['12..']);
    const cursor = region.cells[0]![2]!;
    expect(cursor.underline && cursor.blink).toBe(true);
    expect(region.cells[0]![0]!.underline).toBe(false);
  });

  it('has no cursor by default and stops at the right edge', () => {
    expect(fieldRegion('', 3, 1, 0).cells[0]!.some((c) => c?.underline)).toBe(false);
    expect(fieldRegion('', 10, 1, 35).cells[0]).toHaveLength(5);
  });
});

describe('menuItemRegion', () => {
  it('draws the number in inverse, then the label', () => {
    const region = menuItemRegion('News', 1, 18, 2);
    expect(text(region.cells)).toEqual([' 1  News']);
    expect(region.cells[0]![1]!.inverse).toBe(true);
    expect(region.cells[0]![4]!.inverse).toBe(false);
    expect(menuItemRegion('News', 1, 18, 2, { selected: true }).cells[0]![4]!.inverse).toBe(true);
  });
});

describe('frameRegion', () => {
  it('draws mosaic edges and leaves the inside transparent', () => {
    expect(text(frameRegion(5, 1, 4, 6).cells)).toEqual(['######', '#····#', '#····#', '######']);
  });

  it('writes the title on the top edge and can fill the inside', () => {
    const region = frameRegion(5, 1, 3, 12, { title: 'MENU', fill: 'blue' });
    expect(text(region.cells)[0]).toBe('## MENU ####');
    expect(region.cells[1]![3]).toMatchObject({ bg: 4 });
  });

  it('uses corner and edge masks that join up', () => {
    const [top, middle] = frameRegion(5, 1, 3, 3).cells;
    expect(top!.map((c) => c!.mask)).toEqual([0b100000, 0b110000, 0b010000]);
    expect([middle![0]!.mask, middle![2]!.mask]).toEqual([0b101010, 0b010101]);
  });
});

const masks = (cells: readonly (readonly (Cell | null)[])[]) => cells.map((row) => row.map((c) => c?.mask ?? null));

describe('keyHintRegion', () => {
  it('writes the key name in inverse, then the text', () => {
    const region = keyHintRegion('Next', 'next page', 23, 2, { keyFg: 'green' });
    expect(text(region.cells)).toEqual([' Next  next page']);
    const [key, after] = [region.cells[0]![1]!, region.cells[0]![7]!];
    expect([key.inverse, key.fg]).toEqual([true, 2]);
    expect([after.inverse, after.fg]).toEqual([false, 6]);
  });

  it('is cut at the right edge, also on row 0', () => {
    expect(text(keyHintRegion('Send', 'send it', 0, 34).cells)).toEqual([' Send ']);
    expect(text(keyHintRegion('Send', '', 5, 0).cells)).toEqual([' Send ']);
  });
});

describe('progress bar', () => {
  it('counts half cells, rounded and kept between 0 and the full bar', () => {
    expect(progressSteps(50, 100, 10)).toBe(10);
    expect(progressSteps(1, 3, 10)).toBe(7);
    expect(progressSteps(-5, 100, 10)).toBe(0);
    expect(progressSteps(500, 100, 10)).toBe(20);
    expect(progressSteps(5, 0, 10)).toBe(0);
    expect(progressSteps(Number.NaN, 100, 10)).toBe(0);
    expect(progressPercent(1, 3)).toBe(33);
  });

  it('fills whole cells, then the left half of the next one', () => {
    const region = progressRegion(25, 100, 10, 0, 6, { fg: 'green', bg: 'blue' });
    expect(masks(region.cells)).toEqual([[SIXEL_FULL, SIXEL_LEFT, 0, 0, 0, 0]]);
    expect(region.cells[0]!.every((cell) => cell!.fg === 2 && cell!.bg === 4)).toBe(true);
  });

  it('writes the percentage on 5 cells after the bar', () => {
    const region = progressRegion(7, 10, 10, 0, 4, { showValue: true });
    expect(text(region.cells)).toEqual(['####  70%']);
    expect(text(progressRegion(1, 1, 10, 0, 4, { showValue: true }).cells)).toEqual(['#### 100%']);
    expect(text(progressRegion(1, 1, 10, 34, 4, { showValue: true }).cells)).toEqual(['#### 1']);
  });
});

describe('big text', () => {
  it('draws each dot of the font as one sixel, 3 × 4 cells per character', () => {
    const block = bigTextMasks('A');
    expect(block).toHaveLength(4);
    expect(block.every((row) => row.length === 3)).toBe(true);
    // The same masks, from a bitmap made of the glyph: a blank row, rows 0 to 9, a blank row.
    const dots = glyphBitmap('A')!;
    const rows = ['......', ...dots.map((bits) => [1, 2, 3, 4, 5, 6].map((c) => (bits & (0x80 >> c) ? '#' : '.')).join('')), '......'];
    expect(block).toEqual(bitmapToMasks(rows));
  });

  it('starts a new line on \n and drops the accent the font lacks', () => {
    expect(bigTextMasks('AB\nC')).toHaveLength(8);
    expect(bigTextMasks('AB\nC')[0]).toHaveLength(6);
    expect(bigTextMasks('É')).toEqual(bigTextMasks('E'));
    expect(bigTextMasks('一').flat().every((mask) => mask === 0)).toBe(true);
  });

  it('is placed from its top-left cell and cut at the screen edges', () => {
    const region = bigTextRegion('HELLO', 22, 30, { fg: 'cyan', disjoint: true });
    expect([region.top, region.left]).toEqual([22, 30]);
    expect(region.cells).toHaveLength(3);
    expect(region.cells[0]).toHaveLength(10);
    const lit = region.cells.flat().find((cell) => cell!.mask !== 0)!;
    expect([lit.set, lit.fg, lit.underline]).toEqual(['G1', 6, true]);
  });
});

describe('tableRegion', () => {
  const columns = [
    { header: 'Name', width: 10 },
    { header: 'Price', width: 6, align: 'right' as const, fg: 'yellow' as const },
  ];

  it('writes a header row and the rows, aligned, with transparent gaps', () => {
    const region = tableRegion(columns, [['Tea', '1.20'], ['Croissant!!', '0.90']], 5, 2);
    expect(region.top).toBe(5);
    expect(tableWidth(columns)).toBe(17);
    // The header of a right-aligned column is right-aligned too.
    expect(text(region.cells)).toEqual(['Name········Price', 'Tea··········1.20', 'Croissant!···0.90']);
    expect(region.cells[0]![0]!.fg).toBe(6);
    expect(region.cells[1]![13]!.fg).toBe(3);
  });

  it('draws leaders after left-aligned texts, except in the last column and the header', () => {
    const region = tableRegion([{ header: 'Key', width: 8 }, { width: 5 }], [['Send', 'ready'], ['', 'empty']], 0, 0, {
      leader: '.',
      spacing: 2,
    });
    expect(text(region.cells)).toEqual(['Key···········', '··············', 'Send ...·ready', '··············', '·········empty']);
    expect(region.cells[2]![5]!.fg).toBe(4);
  });

  it('stops at the last row and the right edge', () => {
    const region = tableRegion([{ width: 30 }, { width: 30 }], [['A', 'B'], ['C', 'D']], 24, 0);
    expect(region.cells).toHaveLength(1);
    expect(region.cells[0]).toHaveLength(40);
    expect(text(region.cells)[0]!.trim().replace(/·/g, '')).toBe('AB');
  });
});

describe('dividerRegion', () => {
  it('draws the middle sixels, or whole cells, cut at the right edge', () => {
    expect(masks(dividerRegion(22, 36, 10).cells)).toEqual([[0b001100, 0b001100, 0b001100, 0b001100]]);
    const thick = dividerRegion(22, 0, 2, { thickness: 'thick', disjoint: true, fg: 'red' }).cells[0]![0]!;
    expect([thick.mask, thick.underline, thick.fg]).toEqual([SIXEL_FULL, true, 1]);
  });
});

describe('textAreaRegion', () => {
  it('wraps the value character by character and places the cursor on its line', () => {
    const region = textAreaRegion('HELLO WORLD', 5, 3, 8, 2, { cursor: 11 });
    expect(text(region.cells)).toEqual(['HELLO', ' WORL', 'D....']);
    expect(region.cells[2]![1]!.underline).toBe(true);
    expect(region.cells[2]![1]!.blink).toBe(true);
    expect(region.cells.flat().filter((cell) => cell!.underline)).toHaveLength(1);
  });

  it('shows line breaks as spaces and is cut at the screen edges', () => {
    expect(text(textAreaRegion('A\nB', 4, 1, 1, 0).cells)).toEqual(['A B.']);
    const cut = textAreaRegion('ABCDEFGH', 4, 4, 23, 38);
    expect(text(cut.cells)).toEqual(['AB', 'EF']);
  });
});
