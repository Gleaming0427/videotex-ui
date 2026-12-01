'use client';

import { useMemo, type CSSProperties, type HTMLAttributes } from 'react';
import { BLANK_CELL, type Cell } from '../core/cell';
import { toColor, type ColorInput } from '../core/palette';
import { bigTextMasks, bigTextRegion } from '../core/regions';
import { CellGrid, gridArea, useScreen } from './cells';
import { cx } from './cx';

export interface BigTextProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** The text. `\n` starts a new line. */
  children: string;
  /** Makes it a heading of this level. Without it, a paragraph. */
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Default: 'yellow'. */
  fg?: ColorInput;
  /** Color around the dots. Default: black. */
  bg?: ColorInput;
  blink?: boolean;
  /** Disjoint (separated) mosaics: every dot stands apart. Default: false. */
  disjoint?: boolean;
  /** Top-left cell on a Screen (ignored elsewhere). Default: row 1, column 0. */
  row?: number;
  col?: number;
  /** Off screen: CSS pixels per screen dot. Default: 2. */
  scale?: number;
}

/**
 * Big text drawn with mosaic characters, as on the banners of Videotex services: each dot of the
 * Videotex UI font becomes a sixel, so a character takes 3 × 4 cells (13 characters per line of the screen).
 */
export function BigText({
  children,
  level,
  fg = 'yellow',
  bg,
  blink = false,
  disjoint = false,
  row = 1,
  col = 0,
  scale = 2,
  className,
  style,
  ...rest
}: BigTextProps) {
  const screen = useScreen();
  const Element = level ? (`h${level}` as const) : 'p';
  const region = useMemo(
    () => (screen ? bigTextRegion(children, row, col, { fg, bg, blink, disjoint }) : null),
    [screen, children, row, col, fg, bg, blink, disjoint],
  );
  const cells = useMemo((): Cell[][] | null => {
    if (screen) return null;
    const colors = { fg: toColor(fg), bg: bg === undefined ? BLANK_CELL.bg : toColor(bg) };
    return bigTextMasks(children).map((line) =>
      line.map((mask) => ({ ...BLANK_CELL, ...colors, set: 'G1', mask, blink, underline: disjoint })),
    );
  }, [screen, children, fg, bg, blink, disjoint]);

  if (!region) {
    return (
      <Element
        className={cx('vtx-mosaic', 'vtx-big-text', className)}
        style={{ '--vtx-px': `${scale}px`, ...style } as CSSProperties}
        {...rest}
      >
        <span className="vtx-sr-only">{children}</span>
        <CellGrid cells={cells ?? []} />
      </Element>
    );
  }

  const height = region.cells.length;
  const width = region.cells[0]?.length ?? 0;
  return (
    <Element className={className} style={{ ...gridArea(region.top, region.left, height, width), ...style }} {...rest}>
      <span className="vtx-sr-only">{children}</span>
      <CellGrid cells={region.cells} origin={region} />
    </Element>
  );
}
