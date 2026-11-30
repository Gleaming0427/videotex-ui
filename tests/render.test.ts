import { describe, expect, it } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import { glyphBitmap } from '../src/core/font';
import { CELL_HEIGHT, CELL_WIDTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../src/core/grid';
import { SIXEL_FULL } from '../src/core/mosaic';
import { COLOR_RGB, GREY_RGB } from '../src/core/palette';
import { hasBlinking, renderPage, renderPageDots } from '../src/core/render';

const dot = (dots: Uint8Array, x: number, y: number) => dots[y * SCREEN_WIDTH + x]!;

/** The dots of one cell as rows of '#' (foreground) and '.' (anything else). */
function cellRows(dots: Uint8Array, row: number, col: number, fg: number, width = 1, height = 1): string[] {
  const rows: string[] = [];
  for (let y = (row + 1 - height) * CELL_HEIGHT; y < (row + 1) * CELL_HEIGHT; y++) {
    let line = '';
    for (let x = col * CELL_WIDTH; x < (col + width) * CELL_WIDTH; x++) line += dot(dots, x, y) === fg ? '#' : '.';
    rows.push(line);
  }
  return rows;
}

const glyphRows = (char: string) =>
  glyphBitmap(char)!.map((bits) => bits.toString(2).padStart(CELL_WIDTH, '0').replaceAll('1', '#').replaceAll('0', '.'));

describe('renderPage', () => {
  it('draws a blank page in black, 320 × 250 dots', () => {
    const image = renderPage(new PageBuilder().build());
    expect(image.width).toBe(SCREEN_WIDTH);
    expect(image.height).toBe(SCREEN_HEIGHT);
    expect([...image.data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect(renderPageDots(new PageBuilder().build()).every((d) => d === 0)).toBe(true);
  });

  it('draws a character with its glyph from the font', () => {
    const dots = renderPageDots(new PageBuilder().moveTo(2, 3).print('A', { fg: 'yellow', bg: 'blue' }).build());
    expect(cellRows(dots, 2, 3, 3)).toEqual(glyphRows('A'));
    expect(dot(dots, 3 * CELL_WIDTH, 2 * CELL_HEIGHT)).toBe(4);
  });

  it('swaps the colors of inverse characters', () => {
    const dots = renderPageDots(new PageBuilder().moveTo(1, 0).print('B', { fg: 'red', inverse: true }).build());
    expect(dot(dots, 0, CELL_HEIGHT)).toBe(1);
    expect(cellRows(dots, 1, 0, 0)).toEqual(glyphRows('B'));
  });

  it('draws mosaics, with gaps on the left and at the bottom of each sixel when disjoint', () => {
    const dots = renderPageDots(
      new PageBuilder().moveTo(1, 0).mosaic(SIXEL_FULL, { fg: 'green' }).mosaic(SIXEL_FULL, { fg: 'green', underline: true }).build(),
    );
    expect(cellRows(dots, 1, 0, 2)).toEqual(Array(10).fill('########'));
    expect(cellRows(dots, 1, 1, 2)).toEqual([
      '.###.###',
      '.###.###',
      '........',
      '.###.###',
      '.###.###',
      '.###.###',
      '........',
      '.###.###',
      '.###.###',
      '........',
    ]);
  });

  it('grows double sizes up and to the right, over the covered cells', () => {
    const dots = renderPageDots(new PageBuilder().moveTo(5, 2).print('H', { size: 'double-size' }).build());
    const expected = glyphRows('H').flatMap((line) => {
      const wide = [...line].map((c) => c + c).join('');
      return [wide, wide];
    });
    expect(cellRows(dots, 5, 2, 7, 2, 2)).toEqual(expected);
  });

  it('underlines text on the bottom row of the cell', () => {
    const dots = renderPageDots(new PageBuilder().moveTo(1, 0).print(' ', { underline: true }).build());
    expect(cellRows(dots, 1, 0, 7).at(-1)).toBe('########');
    expect(cellRows(dots, 1, 0, 7).slice(0, -1).every((line) => line === '........')).toBe(true);
  });

  it('leaves blinking characters out during the off half of a blink, and keeps their background', () => {
    const page = new PageBuilder().moveTo(1, 0).print('X', { blink: true, bg: 'magenta' }).build();
    expect(hasBlinking(page)).toBe(true);
    expect(hasBlinking(new PageBuilder().build())).toBe(false);
    const off = renderPageDots(page, { blinkOn: false });
    expect(cellRows(off, 1, 0, 5)).toEqual(Array(10).fill('########'));
    expect(cellRows(renderPageDots(page), 1, 0, 7)).toEqual(glyphRows('X'));
  });

  it('draws only the visible cells, for progressive display', () => {
    const page = new PageBuilder().moveTo(0, 0).print('AB', { bg: 'red' }).build();
    const dots = renderPageDots(page, { visible: (index) => index === 0 });
    expect(dot(dots, 0, 0)).toBe(1);
    expect(dot(dots, CELL_WIDTH, 0)).toBe(0);
  });

  it('shows accented letters missing from the font without their accent', () => {
    const dots = renderPageDots(new PageBuilder().moveTo(1, 0).print('É').build());
    expect(cellRows(dots, 1, 0, 7)).toEqual(glyphRows('E'));
  });

  it('scales up and uses the chosen palette', () => {
    const page = new PageBuilder().fill(0, 0, 1, 1, { bg: 'green' }).build();
    const big = renderPage(page, { scale: 2 });
    expect(big.width).toBe(SCREEN_WIDTH * 2);
    const hex = (data: Uint8ClampedArray, i: number) => `#${[...data.slice(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    expect(hex(big.data, 0)).toBe(COLOR_RGB[2]);
    expect(hex(big.data, (big.width + 1) * 4)).toBe(COLOR_RGB[2]);
    expect(hex(renderPage(page, { palette: 'monochrome' }).data, 0)).toBe(GREY_RGB[2]);
    expect(() => renderPage(page, { scale: 1.5 })).toThrow(RangeError);
  });
});
