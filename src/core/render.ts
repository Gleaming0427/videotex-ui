// Pixel-exact rendering of a page: the 320 × 250 dots of the screen, drawn the same way as the DOM
// screen. Used by the Canvas renderer and for PNG export; it needs no browser.
import { displayedColors, sizeSpan, type Cell } from './cell';
import { glyphBitmap } from './font';
import { CELL_HEIGHT, CELL_WIDTH, COLS, ROWS, SCREEN_HEIGHT, SCREEN_WIDTH } from './grid';
import { SIXEL_ROW_HEIGHTS, SIXEL_WIDTH } from './mosaic';
import type { Page } from './page';
import { paletteOf, type PaletteName, type VtxColor } from './palette';

export interface RenderPageOptions {
  /** Default: 'color'. */
  readonly palette?: PaletteName;
  /** Pixels per screen dot. Default: 1. */
  readonly scale?: number;
  /** Whether blinking characters are drawn: true (default) for the "on" half of a blink, false for the "off" half. */
  readonly blinkOn?: boolean;
  /**
   * Which cells are drawn, by index (row × 40 + column); the others stay black, like cells not yet received.
   * Used for progressive display. Default: all.
   */
  readonly visible?: (index: number) => boolean;
  /** Cell of the cursor, drawn in the complementary colors when `cursorOn` is true (the default). */
  readonly cursor?: { readonly row: number; readonly col: number } | null;
  /** Which half of the cursor's blinking: true draws it, false leaves the cell as it is. Default: true. */
  readonly cursorOn?: boolean;
}

export interface PageImage {
  readonly width: number;
  readonly height: number;
  /** RGBA, 4 bytes per pixel, row by row. */
  readonly data: Uint8ClampedArray;
}

const ROW_OFFSETS = [0, SIXEL_ROW_HEIGHTS[0], SIXEL_ROW_HEIGHTS[0] + SIXEL_ROW_HEIGHTS[1]] as const;
/** The bottom dot row, lit by underlining across the whole cell. */
const UNDERLINE_ROW = CELL_HEIGHT - 1;

function fill(dots: Uint8Array, x: number, y: number, width: number, height: number, color: VtxColor): void {
  const x0 = Math.max(0, x);
  const x1 = Math.min(SCREEN_WIDTH, x + width);
  for (let row = Math.max(0, y); row < Math.min(SCREEN_HEIGHT, y + height); row++) {
    dots.fill(color, row * SCREEN_WIDTH + x0, row * SCREEN_WIDTH + Math.max(x0, x1));
  }
}

/** The glyph of a G0 character; an accented letter missing from the font falls back to its base letter. */
function textGlyph(char: string): readonly number[] | undefined {
  return glyphBitmap(char) ?? glyphBitmap(char.normalize('NFD').charAt(0));
}

function drawGlyph(dots: Uint8Array, cell: Cell, row: number, col: number): void {
  const { fg } = displayedColors(cell);
  const left = col * CELL_WIDTH;
  if (cell.set === 'G1') {
    // Disjoint mosaics: each sixel loses one dot on the left and one at the bottom (STUM 1B, part 1, ch. 3, §2.3.2).
    const gap = cell.underline ? 1 : 0;
    for (let bit = 0; bit < 6; bit++) {
      if ((cell.mask & (1 << bit)) === 0) continue;
      const r = bit >> 1;
      fill(dots, left + (bit & 1) * SIXEL_WIDTH + gap, row * CELL_HEIGHT + ROW_OFFSETS[r]!, SIXEL_WIDTH - gap, SIXEL_ROW_HEIGHTS[r]! - gap, fg);
    }
    return;
  }
  const rows = [...(textGlyph(cell.char) ?? [])];
  while (rows.length < CELL_HEIGHT) rows.push(0);
  if (cell.underline) rows[UNDERLINE_ROW] = 0xff;
  // Double sizes grow from the bottom left of the cell: up and to the right (STUM 1B, part 2, ch. 2, §1.2.4.2).
  const { width: sx, height: sy } = sizeSpan(cell.size);
  const top = (row + 1) * CELL_HEIGHT - CELL_HEIGHT * sy;
  rows.forEach((bits, y) => {
    for (let x = 0; x < CELL_WIDTH; x++) {
      if (bits & (1 << (CELL_WIDTH - 1 - x))) fill(dots, left + x * sx, top + y * sy, sx, sy, fg);
    }
  });
}

/** Palette index of every dot of the screen. */
export function renderPageDots(page: Page, options: Omit<RenderPageOptions, 'palette' | 'scale'> = {}): Uint8Array {
  const { blinkOn = true, visible = () => true, cursor, cursorOn = true } = options;
  const dots = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  const shown = (row: number, col: number) => visible(row * COLS + col);
  // Backgrounds, then ordinary characters, then double sizes, which cover their neighbours.
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if (shown(row, col)) fill(dots, col * CELL_WIDTH, row * CELL_HEIGHT, CELL_WIDTH, CELL_HEIGHT, displayedColors(page.cells[row]![col]!).bg);
    }
  }
  for (const doubles of [false, true]) {
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const cell = page.cells[row]![col]!;
        if (cell.covered || !shown(row, col) || (cell.size !== 'normal') !== doubles || (cell.blink && !blinkOn)) continue;
        drawGlyph(dots, cell, row, col);
      }
    }
  }
  if (cursor && cursorOn && cursor.row >= 0 && cursor.row < ROWS && cursor.col >= 0 && cursor.col < COLS) {
    // The cursor alternates the cell, character and background, with the complementary colors; it covers one
    // cell only (STUM 1B, part 2, ch. 2, §1.2.6.4). Colors are 3 bits, red, green and blue: the complement is 7 - c.
    for (let y = 0; y < CELL_HEIGHT; y++) {
      const start = (cursor.row * CELL_HEIGHT + y) * SCREEN_WIDTH + cursor.col * CELL_WIDTH;
      for (let x = start; x < start + CELL_WIDTH; x++) dots[x] = 7 - dots[x]!;
    }
  }
  return dots;
}

/**
 * The page as RGBA pixels, `scale` pixels per dot: 320 × 250 dots, as drawn by the DOM screen.
 * Characters missing from the Videotex UI font are left blank, except accented letters, which lose
 * their accent. The CRT effect is not part of the picture.
 */
export function renderPage(page: Page, options: RenderPageOptions = {}): PageImage {
  const { palette = 'color', scale = 1 } = options;
  if (!Number.isInteger(scale) || scale < 1) throw new RangeError(`scale must be a whole number of at least 1, got ${scale}.`);
  const colors = paletteOf(palette).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const dots = renderPageDots(page, options);
  const width = SCREEN_WIDTH * scale;
  const height = SCREEN_HEIGHT * scale;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const dotRow = Math.floor(y / scale) * SCREEN_WIDTH;
    for (let x = 0; x < width; x++) {
      const color = colors[dots[dotRow + Math.floor(x / scale)]!]!;
      const i = (y * width + x) * 4;
      data[i] = color[0]!;
      data[i + 1] = color[1]!;
      data[i + 2] = color[2]!;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Whether a page has blinking characters, so a renderer knows if it must animate. */
export function hasBlinking(page: Page): boolean {
  return page.cells.some((row) => row.some((cell) => cell.blink && !cell.covered && (cell.set === 'G1' ? cell.mask !== 0 : true)));
}
