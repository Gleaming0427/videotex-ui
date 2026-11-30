'use client';

// Cell rendering shared by Screen and by the components placed on it.
import { createContext, memo, useContext, useEffect, useId, useLayoutEffect, type CSSProperties, type ReactElement } from 'react';
import { displayedColors, type Cell } from '../core/cell';
import type { PaletteName } from '../core/palette';
import { cx } from './cx';
import { mosaicStyle } from './mosaicStyle';

export const CellView = memo(function CellView({ cell, delay }: { cell: Cell; delay?: number | undefined }) {
  const { fg, bg } = displayedColors(cell);
  const style = delay === undefined ? undefined : { animationDelay: `${delay}ms` };
  const anchor = !cell.covered && cell.size !== 'normal';
  let glyph: ReactElement | null = null;

  if (!cell.covered) {
    const blink = cell.blink && 'vtx-blink';
    if (cell.set === 'G1') {
      if (cell.mask !== 0) {
        glyph = <span className={cx('vtx-glyph', `vtx-fg-${fg}`, blink)} style={mosaicStyle(cell.mask, cell.underline)} />;
      }
    } else if (cell.char !== ' ' || cell.underline) {
      glyph = (
        <span
          className={cx('vtx-glyph', `vtx-fg-${fg}`, blink, cell.underline && 'vtx-underline', anchor && `vtx-${cell.size}`)}
        >
          <span className="vtx-char">{cell.char}</span>
        </span>
      );
    }
  }

  return (
    <span className={cx('vtx-cell', `vtx-bg-${bg}`, anchor && 'vtx-anchor')} style={style}>
      {glyph}
    </span>
  );
});

/** Grid placement on the 40 × 25 screen (0-based row and column). */
export function gridArea(top: number, left: number, height: number, width: number): CSSProperties {
  return { gridRow: `${top + 1} / span ${height}`, gridColumn: `${left + 1} / span ${width}` };
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Cells drawn by a component on the screen, from row `top` and column `left`. */
export interface ScreenLayer {
  readonly top: number;
  readonly left: number;
  readonly cells: readonly (readonly (Cell | null)[])[];
}

/**
 * A block of cells drawn like the screen. `null` cells stay transparent. Hidden from assistive technologies.
 * On a screen, give `origin` (the screen row and column of the first cell): the cells then count in the
 * progressive display and show at the time their characters would arrive on the line.
 */
export function CellGrid({
  cells,
  origin,
  className,
  style,
}: {
  cells: readonly (readonly (Cell | null)[])[];
  origin?: { readonly top: number; readonly left: number };
  className?: string;
  style?: CSSProperties;
}) {
  const width = Math.max(0, ...cells.map((row) => row.length));
  const screen = useScreen();
  const register = origin ? screen?.register : undefined;
  const id = useId();
  const top = origin?.top ?? 0;
  const left = origin?.left ?? 0;
  // Kept apart: updates are compared by value and change nothing when the cells are the same,
  // while removing and adding again at each render would never settle.
  useIsomorphicLayoutEffect(() => {
    register?.(id, { top, left, cells });
  }, [register, id, top, left, cells]);
  useIsomorphicLayoutEffect(() => {
    if (!register) return;
    return () => register(id, null);
  }, [register, id]);
  const delayAt = register ? screen?.delayAt : undefined;
  return (
    <span
      aria-hidden="true"
      // A new progressive display restarts the reveal animations of these cells.
      key={register ? screen?.revealId : undefined}
      className={cx('vtx-cells', className)}
      data-vtx-timed={register ? '' : undefined}
      style={{
        gridTemplateColumns: `repeat(${width}, var(--vtx-cell-w))`,
        gridTemplateRows: `repeat(${cells.length}, var(--vtx-cell-h))`,
        ...style,
      }}
    >
      {cells.flatMap((row, r) =>
        row.map((cell, c) =>
          cell ? (
            <CellView key={`${r}:${c}`} cell={cell} delay={delayAt?.(top + r, left + c)} />
          ) : (
            <span key={`${r}:${c}`} className="vtx-cell vtx-cell-empty" />
          ),
        ),
      )}
    </span>
  );
}

export interface ScreenContextValue {
  /**
   * True while the page is drawn progressively. Cells of a `CellGrid` with an `origin` show in turn;
   * the rest of the components on the screen stays hidden until it ends.
   */
  readonly revealing: boolean;
  /** Palette of the screen. */
  readonly palette: PaletteName;
  /** Lets a `CellGrid` add its cells to the progressive display (null removes them). */
  readonly register?: (id: string, layer: ScreenLayer | null) => void;
  /** When the cell at this screen position shows, in milliseconds, during a progressive display. */
  readonly delayAt?: (row: number, col: number) => number | undefined;
  /** Changes with each progressive display. */
  readonly revealId?: string | null;
}

export const ScreenContext = createContext<ScreenContextValue | null>(null);

/** The Screen a component is placed on, or null when it is used on its own in a web page. */
export function useScreen(): ScreenContextValue | null {
  return useContext(ScreenContext);
}
