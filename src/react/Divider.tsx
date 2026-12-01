'use client';

import { useMemo, type HTMLAttributes } from 'react';
import { toColor, type ColorInput } from '../core/palette';
import { dividerRegion } from '../core/regions';
import { CellGrid, gridArea, useScreen } from './cells';
import { cx } from './cx';

export interface DividerProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Default: 'blue'. */
  fg?: ColorInput;
  /** Color around the line on a Screen. Default: black. */
  bg?: ColorInput;
  /** 'thin': the middle row of sixels; 'thick': whole cells. Default: 'thin'. */
  thickness?: 'thin' | 'thick';
  /** Disjoint mosaics, which break the line into dashes. Default: false. */
  disjoint?: boolean;
  /** Position and width in cells on a Screen (ignored elsewhere). Default: row 22, the whole width. */
  row?: number;
  col?: number;
  width?: number;
}

/** A horizontal line drawn with mosaic characters, between two parts of a page. */
export function Divider({
  fg = 'blue',
  bg,
  thickness = 'thin',
  disjoint = false,
  row = 22,
  col = 0,
  width = 40,
  className,
  style,
  ...rest
}: DividerProps) {
  const screen = useScreen();
  const region = useMemo(
    () => (screen ? dividerRegion(row, col, width, { fg, bg, thickness, disjoint }) : null),
    [screen, row, col, width, fg, bg, thickness, disjoint],
  );

  if (!region) {
    return (
      <hr
        className={cx(
          'vtx-ui',
          'vtx-divider',
          `vtx-divider-${thickness}`,
          disjoint && 'vtx-divider-disjoint',
          `vtx-fg-${toColor(fg)}`,
          className,
        )}
        style={style}
        {...rest}
      />
    );
  }

  return (
    <div
      role="separator"
      className={className}
      style={{ ...gridArea(region.top, region.left, 1, region.cells[0]?.length ?? 0), ...style }}
      {...rest}
    >
      <CellGrid cells={region.cells} origin={region} />
    </div>
  );
}
