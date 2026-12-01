// Cells drawn by the components placed on a screen. Each function writes with a PageBuilder at
// screen coordinates, so the usual Videotex rules apply, then crops the area the component covers.
import { PageBuilder, type AttributesInput } from './builder';
import { sizeSpan, type Cell, type CharSize } from './cell';
import { glyphBitmap } from './font';
import { CELL_WIDTH, COLS, LAST_ROW, ROWS } from './grid';
import { bitmapToMasks, SIXEL_EMPTY, SIXEL_FULL, SIXEL_LEFT, type SixelMask } from './mosaic';
import { cellAt, cropPage } from './page';
import type { ColorInput } from './palette';

export interface Region {
  readonly top: number;
  readonly left: number;
  /** Row by row; null cells are transparent. */
  readonly cells: readonly (readonly (Cell | null)[])[];
}

const length = (text: string) => [...text].length;
/** The first `size` characters of `text`. */
const clip = (text: string, size: number) => [...text].slice(0, Math.max(0, size)).join('');

export interface TitleOptions {
  readonly fg?: ColorInput;
  readonly bg?: ColorInput;
  readonly size?: CharSize;
  readonly blink?: boolean;
}

/** A title written at (row, col). Double heights grow upwards, as on the page. */
export function titleRegion(text: string, row: number, col: number, options: TitleOptions = {}): Region {
  const { size = 'double-size', ...attrs } = options;
  const page = new PageBuilder().moveTo(row, col).print(text, { ...attrs, size }).build();
  const span = sizeSpan(cellAt(page, row, col).size);
  const width = Math.min(length(text) * span.width, COLS - col);
  const top = row - span.height + 1;
  return { top, left: col, cells: cropPage(page, top, col, span.height, width) };
}

export interface StatusOptions {
  readonly left?: string;
  readonly message?: string;
  readonly right?: string;
  readonly fg?: ColorInput;
  readonly messageFg?: ColorInput;
}

/**
 * Columns of row 0 open to the service: 1 to 36. Columns 37 to 40 belong to the terminal, which shows its
 * state there, such as the "F" or "C" of column 39 (STUM 1B, part 1, ch. 3, "La rangée 00").
 */
export const STATUS_COLS = 36;

/**
 * Row 0, columns 1 to 36: service name on the left, a centered message, something on the right, which
 * ends in column 36. The message keeps a blank column on each side; when there is no room for it, it
 * covers the right part. Texts are cut at column 36.
 */
export function statusRegion(options: StatusOptions): Region {
  const { left = '', message = '', right = '', fg = 'cyan', messageFg = 'yellow' } = options;
  const b = new PageBuilder();
  const rightCol = Math.max(0, STATUS_COLS - length(right));
  if (left) b.moveTo(0, 1).print(clip(left, STATUS_COLS - 1), { fg });
  if (right) b.moveTo(0, rightCol).print(clip(right, STATUS_COLS), { fg });
  if (message) {
    const first = left ? length(left) + 2 : 0;
    const last = (right ? rightCol - 1 : STATUS_COLS) - length(message);
    const centered = Math.floor((COLS - length(message)) / 2);
    const col = Math.max(0, Math.min(Math.max(first, Math.min(centered, last)), STATUS_COLS - 1));
    b.moveTo(0, col).print(clip(message, STATUS_COLS - col), { fg: messageFg });
  }
  return { top: 0, left: 0, cells: cropPage(b.build(), 0, 0, 1, STATUS_COLS) };
}

export interface FieldOptions {
  readonly fg?: ColorInput;
  readonly bg?: ColorInput;
  /** Shown in empty positions. Default: '.' */
  readonly placeholder?: string;
  /** Position of the blinking cursor, or null for none. */
  readonly cursor?: number | null;
}

/** An input zone of `size` cells: the value, then dots, with an underlined blinking cursor. */
export function fieldRegion(value: string, size: number, row: number, col: number, options: FieldOptions = {}): Region {
  const { placeholder = '.', cursor = null, ...colors } = options;
  const chars = [...value];
  const width = Math.max(0, Math.min(size, COLS - col));
  const b = new PageBuilder().moveTo(row, col);
  for (let i = 0; i < width; i++) {
    const here = cursor === i;
    b.print(chars[i] ?? placeholder, { ...colors, underline: here, blink: here });
  }
  return { top: row, left: col, cells: cropPage(b.build(), row, col, 1, width) };
}

export interface MenuItemOptions {
  readonly fg?: ColorInput;
  readonly numberFg?: ColorInput;
  /** Draws the label in inverse, like a selection bar. */
  readonly selected?: boolean;
}

/** One menu line: the number in inverse, then the label. */
export function menuItemRegion(label: string, number: number, row: number, col: number, options: MenuItemOptions = {}): Region {
  const { fg = 'white', numberFg = 'white', selected = false } = options;
  const badge = ` ${number} `;
  const text = ` ${label}`;
  const page = new PageBuilder()
    .moveTo(row, col)
    .print(badge, { fg: numberFg, inverse: true })
    .print(text, { fg, inverse: selected })
    .build();
  const width = Math.min(length(badge) + length(text), COLS - col);
  return { top: row, left: col, cells: cropPage(page, row, col, 1, width) };
}

export interface FrameOptions {
  readonly fg?: ColorInput;
  /** Paints the inside. Without it the inside stays transparent. */
  readonly fill?: ColorInput;
  /** Written in inverse on the top edge. */
  readonly title?: string;
}

// Thin lines along the inner side of the border cells.
const EDGE_TOP: SixelMask = 0b110000;
const EDGE_BOTTOM: SixelMask = 0b000011;
const EDGE_LEFT: SixelMask = 0b101010;
const EDGE_RIGHT: SixelMask = 0b010101;
const CORNER_TOP_LEFT: SixelMask = 0b100000;
const CORNER_TOP_RIGHT: SixelMask = 0b010000;
const CORNER_BOTTOM_LEFT: SixelMask = 0b000010;
const CORNER_BOTTOM_RIGHT: SixelMask = 0b000001;

/** A mosaic border around a rectangle, with an optional title and fill. */
export function frameRegion(top: number, left: number, height: number, width: number, options: FrameOptions = {}): Region {
  const { fg = 'cyan', fill, title } = options;
  const bottom = Math.min(top + height - 1, LAST_ROW);
  const right = Math.min(left + width - 1, COLS - 1);
  const attrs: AttributesInput = fill === undefined ? { fg } : { fg, bg: fill };
  const b = new PageBuilder();
  if (fill !== undefined) b.fill(top + 1, left + 1, bottom - top - 1, right - left - 1, { bg: fill });
  for (let col = left; col <= right; col++) {
    const first = col === left;
    const last = col === right;
    b.moveTo(top, col).mosaic(first ? CORNER_TOP_LEFT : last ? CORNER_TOP_RIGHT : EDGE_TOP, attrs);
    b.moveTo(bottom, col).mosaic(first ? CORNER_BOTTOM_LEFT : last ? CORNER_BOTTOM_RIGHT : EDGE_BOTTOM, attrs);
  }
  for (let row = top + 1; row < bottom; row++) {
    b.moveTo(row, left).mosaic(EDGE_LEFT, attrs);
    b.moveTo(row, right).mosaic(EDGE_RIGHT, attrs);
  }
  if (title && right - left >= 4) {
    const room = right - left - 3;
    b.moveTo(top, left + 2).print(` ${[...title].slice(0, room - 2).join('')} `, { fg, inverse: true });
  }
  const border = (row: number, col: number) => row === top || row === bottom || col === left || col === right;
  const keep = fill === undefined ? border : () => true;
  return { top, left, cells: cropPage(b.build(), top, left, bottom - top + 1, right - left + 1, keep) };
}

export interface KeyHintOptions {
  /** Color of the key name, shown in inverse. Default: 'white'. */
  readonly keyFg?: ColorInput;
  /** Color of the text after it. Default: 'cyan'. */
  readonly fg?: ColorInput;
}

/** A function key hint, as at the bottom of Minitel pages: the key name in inverse, then what it does. */
export function keyHintRegion(keyLabel: string, text: string, row: number, col: number, options: KeyHintOptions = {}): Region {
  const { keyFg = 'white', fg = 'cyan' } = options;
  const badge = clip(` ${keyLabel} `, COLS - col);
  const after = text ? clip(` ${text}`, COLS - col - length(badge)) : '';
  const page = new PageBuilder().moveTo(row, col).print(badge, { fg: keyFg, inverse: true }).print(after, { fg }).build();
  return { top: row, left: col, cells: cropPage(page, row, col, 1, length(badge) + length(after)) };
}

export interface ProgressOptions {
  /** Color of the filled part. Default: 'green'. */
  readonly fg?: ColorInput;
  /** Color of the rest of the bar. Default: 'blue'. */
  readonly bg?: ColorInput;
  /** Writes the percentage after the bar, on 5 cells. Default: false. */
  readonly showValue?: boolean;
  /** Color of the percentage. Default: 'white'. */
  readonly valueFg?: ColorInput;
}

/** `value` out of `max` as a whole percentage, from 0 to 100. */
export function progressPercent(value: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(value)) return 0;
  return Math.round(Math.min(1, Math.max(0, value / max)) * 100);
}

/**
 * Lit half cells of a bar of `width` cells showing `value` out of `max`. A mosaic cell has 2 columns
 * of sixels, so the bar moves by half a cell.
 */
export function progressSteps(value: number, max: number, width: number): number {
  const steps = Math.max(0, Math.floor(width)) * 2;
  if (!(max > 0) || !Number.isFinite(value)) return 0;
  return Math.round(Math.min(1, Math.max(0, value / max)) * steps);
}

/** A bar of `width` mosaic cells: the filled part in `fg`, the rest in `bg`. */
export function progressRegion(
  value: number,
  max: number,
  row: number,
  col: number,
  width: number,
  options: ProgressOptions = {},
): Region {
  const { fg = 'green', bg = 'blue', showValue = false, valueFg = 'white' } = options;
  const size = Math.max(0, Math.min(Math.floor(width), COLS - col));
  const lit = progressSteps(value, max, width);
  const masks = Array.from({ length: size }, (_, i) => {
    const columns = lit - i * 2;
    return columns >= 2 ? SIXEL_FULL : columns === 1 ? SIXEL_LEFT : SIXEL_EMPTY;
  });
  const b = new PageBuilder().moveTo(row, col).mosaic(masks, { fg, bg });
  const percent = showValue ? clip(` ${String(progressPercent(value, max)).padStart(3)}%`, COLS - col - size) : '';
  if (percent) b.print(percent, { fg: valueFg });
  return { top: row, left: col, cells: cropPage(b.build(), row, col, 1, size + length(percent)) };
}

/** Sixel rows per line of big text: the 10 dot rows of a font cell, with a blank row above and below. */
const BIG_TEXT_ROWS = 12;
/** Sixel columns per character of big text: the 5 columns of a glyph and one of spacing. */
const BIG_TEXT_COLS = 6;

/**
 * Big text drawn with mosaic characters: each dot of the Videotex UI font becomes one sixel. A character
 * takes 3 × 4 cells; `\n` starts a new line. Accented letters missing from the font lose their accent;
 * other missing characters are blank. Write the result with `PageBuilder.mosaicBlock`.
 */
export function bigTextMasks(text: string): SixelMask[][] {
  const lines = text.split('\n').map((line) => [...line.replace(/\r/g, '')]);
  const width = Math.max(0, ...lines.map((chars) => chars.length)) * BIG_TEXT_COLS;
  const bitmap = Array.from({ length: lines.length * BIG_TEXT_ROWS }, () => Array<boolean>(width).fill(false));
  lines.forEach((chars, line) => {
    chars.forEach((char, index) => {
      const dots = glyphBitmap(char) ?? glyphBitmap(char.normalize('NFD').charAt(0));
      dots?.forEach((bits, dotRow) => {
        for (let x = 0; x < BIG_TEXT_COLS; x++) {
          // Glyphs sit in columns 1 to 5 of the cell; bit 7 is column 0.
          if (bits & (1 << (CELL_WIDTH - 2 - x))) bitmap[line * BIG_TEXT_ROWS + 1 + dotRow]![index * BIG_TEXT_COLS + x] = true;
        }
      });
    });
  });
  return bitmapToMasks(bitmap);
}

export interface BigTextOptions {
  /** Default: 'yellow'. */
  readonly fg?: ColorInput;
  /** Color around the dots. Default: black. */
  readonly bg?: ColorInput;
  readonly blink?: boolean;
  /** Disjoint (separated) mosaics: every dot stands apart. Default: false. */
  readonly disjoint?: boolean;
}

/** Big text whose top-left cell is at (row, col), cut at the edges of the screen. */
export function bigTextRegion(text: string, row: number, col: number, options: BigTextOptions = {}): Region {
  const { fg = 'yellow', bg, blink = false, disjoint = false } = options;
  const masks = bigTextMasks(text);
  const width = Math.max(0, Math.min(masks[0]?.length ?? 0, COLS - col));
  const height = Math.max(0, Math.min(masks.length, ROWS - row));
  const b = new PageBuilder();
  if (width > 0) {
    masks.slice(0, height).forEach((line, i) => {
      b.moveTo(row + i, col).mosaic(line.slice(0, width), { fg, bg, blink, underline: disjoint });
    });
  }
  return { top: row, left: col, cells: cropPage(b.build(), row, col, height, width) };
}

export interface TableColumn {
  /** Written on the first row, in `headerFg`. */
  readonly header?: string;
  /** Width in cells. Longer texts are cut. */
  readonly width: number;
  /** Default: 'left'. */
  readonly align?: 'left' | 'right';
  /** Color of the cells of this column. Default: the table's `fg`. */
  readonly fg?: ColorInput;
}

export interface TableOptions {
  /** Default: 'white'. */
  readonly fg?: ColorInput;
  /** Default: 'cyan'. */
  readonly headerFg?: ColorInput;
  /**
   * Fills the room after a left-aligned text, up to the next column, after one space: '.' gives dot leaders.
   * Not used in the last column, nor in the header row.
   */
  readonly leader?: string;
  /** Default: 'blue'. */
  readonly leaderFg?: ColorInput;
  /** Rows from one line of the table to the next. Default: 1. */
  readonly spacing?: number;
  /** Blank cells between two columns. Default: 1. */
  readonly gap?: number;
}

/** Width of a table, gaps included. */
export function tableWidth(columns: readonly TableColumn[], gap = 1): number {
  return columns.reduce((sum, column, i) => sum + Math.max(0, Math.floor(column.width)) + (i > 0 ? gap : 0), 0);
}

/**
 * A table written from (row, col): a header row when a column has a header, then one line per row.
 * Only the texts and the leaders are written: the gaps between them stay transparent.
 */
export function tableRegion(
  columns: readonly TableColumn[],
  rows: readonly (readonly string[])[],
  row: number,
  col: number,
  options: TableOptions = {},
): Region {
  const { fg = 'white', headerFg = 'cyan', leader, leaderFg = 'blue', spacing = 1, gap = 1 } = options;
  const step = Math.max(1, Math.floor(spacing));
  const space = Math.max(0, Math.floor(gap));
  const fill = leader ? [...leader][0] : undefined;
  const header = columns.some((column) => column.header !== undefined);
  const lines: { readonly texts: readonly string[]; readonly header: boolean }[] = [
    ...(header ? [{ texts: columns.map((column) => column.header ?? ''), header: true }] : []),
    ...rows.map((texts) => ({ texts, header: false })),
  ];
  const b = new PageBuilder();
  const written = new Set<number>();
  const write = (r: number, c: number, text: string, color: ColorInput) => {
    const visible = clip(text, COLS - c);
    if (!visible) return;
    b.moveTo(r, c).print(visible, { fg: color });
    for (let i = 0; i < length(visible); i++) written.add(r * COLS + c + i);
  };
  lines.forEach((line, k) => {
    const r = row + k * step;
    if (r > LAST_ROW) return;
    let x = col;
    columns.forEach((column, i) => {
      const width = Math.max(0, Math.floor(column.width));
      if (x < COLS) {
        const text = clip(line.texts[i] ?? '', width);
        const pad = width - length(text);
        if (column.align === 'right') {
          write(r, x + pad, text, line.header ? headerFg : (column.fg ?? fg));
        } else {
          write(r, x, text, line.header ? headerFg : (column.fg ?? fg));
          const last = i === columns.length - 1;
          if (fill && !line.header && !last && text && pad >= 2) {
            write(r, x + length(text), ` ${fill.repeat(pad - 1)}`, leaderFg);
          }
        }
      }
      x += width + space;
    });
  });
  const height = lines.length > 0 ? (lines.length - 1) * step + 1 : 0;
  const keep = (r: number, c: number) => written.has(r * COLS + c);
  return { top: row, left: col, cells: cropPage(b.build(), row, col, height, tableWidth(columns, space), keep) };
}

export interface DividerOptions {
  /** Default: 'blue'. */
  readonly fg?: ColorInput;
  /** Color around the line. Default: black. */
  readonly bg?: ColorInput;
  /** 'thin': the middle row of sixels; 'thick': whole cells. Default: 'thin'. */
  readonly thickness?: 'thin' | 'thick';
  /** Disjoint mosaics, which break the line into dashes. Default: false. */
  readonly disjoint?: boolean;
}

/** Middle row of sixels: a line across the cell, 4 dots high. */
const SIXEL_MIDDLE: SixelMask = 0b001100;

/** A horizontal line of `width` mosaic cells from (row, col). */
export function dividerRegion(row: number, col: number, width: number, options: DividerOptions = {}): Region {
  const { fg = 'blue', bg, thickness = 'thin', disjoint = false } = options;
  const size = Math.max(0, Math.min(Math.floor(width), COLS - col));
  const mask = thickness === 'thick' ? SIXEL_FULL : SIXEL_MIDDLE;
  const page = new PageBuilder().moveTo(row, col).mosaic(Array(size).fill(mask), { fg, bg, underline: disjoint }).build();
  return { top: row, left: col, cells: cropPage(page, row, col, 1, size) };
}

/**
 * A multi-line input zone: `rows` lines of `width` cells. The value goes on to the next line when one is
 * full, character by character, as on a Minitel. `cursor` counts characters from the start of the value.
 */
export function textAreaRegion(
  value: string,
  width: number,
  rows: number,
  row: number,
  col: number,
  options: FieldOptions = {},
): Region {
  const { placeholder = '.', cursor = null, ...colors } = options;
  const chars = [...value];
  const w = Math.max(0, Math.min(Math.floor(width), COLS - col));
  const h = Math.max(0, Math.min(Math.floor(rows), ROWS - row));
  const b = new PageBuilder();
  for (let line = 0; line < h; line++) {
    b.moveTo(row + line, col);
    for (let i = 0; i < w; i++) {
      const index = line * Math.floor(width) + i;
      const here = cursor === index;
      const char = chars[index];
      b.print(char === undefined ? placeholder : /[\r\n]/.test(char) ? ' ' : char, { ...colors, underline: here, blink: here });
    }
  }
  return { top: row, left: col, cells: cropPage(b.build(), row, col, h, w) };
}
