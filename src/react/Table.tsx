'use client';

import { useMemo, type CSSProperties, type HTMLAttributes } from 'react';
import { toColor, type ColorInput } from '../core/palette';
import { tableRegion, tableWidth, type TableColumn } from '../core/regions';
import { CellGrid, gridArea, useScreen } from './cells';
import { cx } from './cx';

export interface TableProps extends Omit<HTMLAttributes<HTMLTableElement>, 'children'> {
  /** Header, width in cells, alignment and color of each column. */
  columns: readonly TableColumn[];
  /** One array of texts per row, in column order. Texts longer than their column are cut on screen. */
  rows: readonly (readonly string[])[];
  /** Accessible name. Shown above the table off screen. */
  caption?: string;
  /** Default: 'white'. */
  fg?: ColorInput;
  /** Default: 'cyan'. */
  headerFg?: ColorInput;
  /** Fills the room after a left-aligned text, up to the next column: '.' gives dot leaders. */
  leader?: string;
  /** Default: 'blue'. */
  leaderFg?: ColorInput;
  /** Rows from one line to the next on a Screen. Default: 1. */
  spacing?: number;
  /** Blank cells between two columns. Default: 1. */
  gap?: number;
  /** Position of the first line on a Screen (ignored elsewhere). */
  row?: number;
  col?: number;
}

/**
 * Rows and columns of text, as in a directory or a timetable. On a screen only the texts are written,
 * so the page shows between the columns; screen readers get a real table with the full texts.
 */
export function Table({
  columns,
  rows,
  caption,
  fg = 'white',
  headerFg = 'cyan',
  leader,
  leaderFg = 'blue',
  spacing = 1,
  gap = 1,
  row = 1,
  col = 0,
  className,
  style,
  ...rest
}: TableProps) {
  const screen = useScreen();
  const region = useMemo(
    () => (screen ? tableRegion(columns, rows, row, col, { fg, headerFg, leader, leaderFg, spacing, gap }) : null),
    [screen, columns, rows, row, col, fg, headerFg, leader, leaderFg, spacing, gap],
  );
  const header = columns.some((column) => column.header !== undefined);
  const fill = leader ? [...leader][0] : undefined;
  const last = columns.length - 1;

  if (!region) {
    return (
      <table
        className={cx('vtx-ui', 'vtx-table', className)}
        style={{ '--vtx-table-gap': Math.max(0, gap), width: `${tableWidth(columns, Math.max(0, gap))}ch`, ...style } as CSSProperties}
        {...rest}
      >
        {caption && <caption>{caption}</caption>}
        <colgroup>
          {columns.map((column, i) => (
            <col key={i} style={{ width: `${Math.max(0, column.width) + (i < last ? Math.max(0, gap) : 0)}ch` }} />
          ))}
        </colgroup>
        {header && (
          <thead>
            <tr>
              {columns.map((column, i) => (
                <th key={i} scope="col" className={cx(`vtx-fg-${toColor(headerFg)}`, column.align === 'right' && 'vtx-table-right')}>
                  {column.header ?? ''}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((texts, r) => (
            <tr key={r}>
              {columns.map((column, i) => {
                const text = texts[i] ?? '';
                const right = column.align === 'right';
                return (
                  <td key={i} className={cx(`vtx-fg-${toColor(column.fg ?? fg)}`, right && 'vtx-table-right')}>
                    {fill && !right && i < last && text ? (
                      <span className="vtx-table-leading">
                        <span>{text}</span>
                        <span className={cx('vtx-table-leader', `vtx-fg-${toColor(leaderFg)}`)} aria-hidden="true">
                          {fill.repeat(Math.max(0, column.width))}
                        </span>
                      </span>
                    ) : (
                      text
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const height = region.cells.length;
  const width = region.cells[0]?.length ?? 0;
  return (
    <div className={className} style={{ ...(height > 0 ? gridArea(region.top, region.left, height, width) : undefined), ...style }}>
      <table className="vtx-sr-only" {...rest}>
        {caption && <caption>{caption}</caption>}
        {header && (
          <thead>
            <tr>
              {columns.map((column, i) => (
                <th key={i} scope="col">
                  {column.header ?? ''}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((texts, r) => (
            <tr key={r}>
              {columns.map((_, i) => (
                <td key={i}>{texts[i] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <CellGrid cells={region.cells} origin={region} />
    </div>
  );
}
