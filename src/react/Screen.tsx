'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Cell } from '../core/cell';
import { CELL_HEIGHT, CELL_WIDTH, COLS, ROWS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../core/grid';
import { pageToPlainText, type Page } from '../core/page';
import type { PaletteName } from '../core/palette';
import { hasBlinking, renderPage } from '../core/render';
import { revealSchedule, type RevealSchedule } from '../core/reveal';
import { CellView, ScreenContext, type ScreenLayer } from './cells';
import { cx } from './cx';
import { drawPage } from './pageCanvas';

export interface ScreenProps extends HTMLAttributes<HTMLElement> {
  /** The page to show, usually made with `PageBuilder`. */
  page: Page;
  /**
   * Components placed on the grid, such as `Title`, `Menu` or `InputField` with `row` and `col`.
   * During a progressive display, their characters are sent with the page: each one shows at its turn.
   */
  children?: ReactNode;
  /** Color Minitel or monochrome Minitel (8 greys). Default: 'color'. */
  palette?: PaletteName;
  /** Scanlines, vignette, glow and a dark border. Default: false. */
  crt?: boolean;
  /** Draws the page progressively at this speed, like a Minitel line (1200 is typical). Default: false. */
  baud?: number | false;
  /**
   * What starts a progressive display. Without it, every new `page` object is drawn again.
   * With it, only a new key is; other page changes show at once (a typed character, a message).
   */
  revealKey?: string | number;
  /**
   * Size of one screen dot, in CSS pixels. 'auto' (default) picks the largest whole number that fits
   * the available width, so the screen stays sharp; below 320 px it shrinks to fit.
   */
  scale?: 'auto' | number;
  /** Lets blinking characters blink. Default: true. */
  blink?: boolean;
  /**
   * 'dom' (default) draws the cells as HTML elements. 'canvas' draws the exact 320 × 250 dots in a canvas,
   * scaled up without blur: the same picture, as a single image (the CRT effect has no glow on characters).
   */
  renderer?: 'dom' | 'canvas';
  /** Called when a progressive display ends. */
  onRevealEnd?: () => void;
  /**
   * Shows a terminal's cursor on this cell (row and column from 0), as `useVideotexSocket` gives it: the cell
   * alternates with its complementary colors (STUM 1B, part 2, ch. 2, §1.2.6.4). Default: none.
   */
  cursor?: ScreenCursor | null;
}

/** A cell of the screen for the cursor. */
export interface ScreenCursor {
  readonly row: number;
  readonly col: number;
}

/** Dark border drawn around the screen in CRT mode, in dots. */
const CRT_BORDER = 12;

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const pageIds = new WeakMap<Page, number>();
let nextPageId = 1;
function pageId(page: Page): number {
  let id = pageIds.get(page);
  if (id === undefined) {
    id = nextPageId++;
    pageIds.set(page, id);
  }
  return id;
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const CELL_KEYS = ['set', 'char', 'mask', 'fg', 'bg', 'blink', 'inverse', 'underline', 'size', 'covered'] as const;

function sameCell(a: Cell | null, b: Cell | null): boolean {
  return a === b || (!!a && !!b && CELL_KEYS.every((key) => a[key] === b[key]));
}

/** Layers are compared by value: components may build new cells at each render. */
function sameLayer(a: ScreenLayer, b: ScreenLayer): boolean {
  if (a.top !== b.top || a.left !== b.left) return false;
  if (a.cells === b.cells) return true;
  return (
    a.cells.length === b.cells.length &&
    a.cells.every((row, r) => row.length === b.cells[r]!.length && row.every((cell, c) => sameCell(cell, b.cells[r]![c] ?? null)))
  );
}

/** The page with the cells of the components over it: what the line sends. */
function withLayers(page: Page, layers: ReadonlyMap<string, ScreenLayer>): Page {
  if (layers.size === 0) return page;
  const rows = page.cells.map((row) => row.slice());
  for (const { top, left, cells } of layers.values()) {
    cells.forEach((line, r) => {
      const row = rows[top + r];
      line.forEach((cell, c) => {
        if (cell && row && left + c >= 0 && left + c < COLS) row[left + c] = cell;
      });
    });
  }
  return { cells: rows };
}

/** Draws the page in the canvas: progressively while `schedule` is set, then with blinking and the cursor. */
function useCanvasPage(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  enabled: boolean,
  page: Page,
  palette: PaletteName,
  schedule: RevealSchedule | null,
  blink: boolean,
  cursorRow: number | null,
  cursorCol: number | null,
): void {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;
    const reduced = prefersReducedMotion();
    let frame = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    if (schedule && !reduced) {
      // Same timing as the DOM grid: a cell shows once its delay has passed.
      const start = performance.now();
      let shown = -1;
      const step = () => {
        const elapsed = performance.now() - start;
        let count = Math.max(shown, 0);
        while (count < schedule.delays.length && schedule.delays[count]! <= elapsed) count++;
        if (count !== shown) {
          shown = count;
          drawPage(canvas, page, { palette, visible: (index) => index < count });
        }
        if (count < schedule.delays.length) frame = requestAnimationFrame(step);
      };
      step();
    } else {
      const cursor = cursorRow === null || cursorCol === null ? null : { row: cursorRow, col: cursorCol };
      drawPage(canvas, page, { palette, cursor });
      if (blink && !reduced && (cursor || hasBlinking(page))) {
        // Half a period on, half off, like the vtx-blink animation; the cursor alternates with it.
        let on = true;
        timer = setInterval(() => {
          on = !on;
          drawPage(canvas, page, { palette, blinkOn: on, cursor, cursorOn: on });
        }, 1000);
      }
    }
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, [canvasRef, enabled, page, palette, schedule, blink, cursorRow, cursorCol]);
}

/** Draws the cursor cell, in its complementary colors, in a canvas of 8 × 10 dots. */
function useCursorCell(canvasRef: RefObject<HTMLCanvasElement | null>, page: Page, palette: PaletteName, row: number | null, col: number | null): void {
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || row === null || col === null) return;
    const { width, data } = renderPage(page, { palette, cursor: { row, col } });
    const cell = new Uint8ClampedArray(CELL_WIDTH * CELL_HEIGHT * 4);
    for (let y = 0; y < CELL_HEIGHT; y++) {
      const from = ((row * CELL_HEIGHT + y) * width + col * CELL_WIDTH) * 4;
      cell.set(data.subarray(from, from + CELL_WIDTH * 4), y * CELL_WIDTH * 4);
    }
    context.putImageData(new ImageData(cell, CELL_WIDTH, CELL_HEIGHT), 0, 0);
  }, [canvasRef, page, palette, row, col]);
}

function useAutoScale(ref: RefObject<HTMLElement | null>, enabled: boolean, dotsWide: number): number {
  const [scale, setScale] = useState(2);
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    const update = (width: number) => {
      if (width <= 0) return;
      const raw = width / dotsWide;
      setScale(raw >= 1 ? Math.floor(raw) : raw);
    };
    update(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) update(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled, dotsWide]);
  return scale;
}

/**
 * A 40 × 25 Videotex screen.
 *
 * The grid is drawn with real text and is hidden from assistive technologies, which read
 * a plain-text version of the page instead.
 */
export function Screen({
  page,
  palette = 'color',
  crt = false,
  baud = false,
  revealKey,
  scale = 'auto',
  blink = true,
  renderer = 'dom',
  onRevealEnd,
  cursor = null,
  children,
  className,
  style,
  'aria-label': ariaLabel = 'Videotex screen',
  ...rest
}: ScreenProps) {
  const rootRef = useRef<HTMLElement>(null);
  const border = crt ? CRT_BORDER : 0;
  const autoScale = useAutoScale(rootRef, scale === 'auto', SCREEN_WIDTH + 2 * border);
  const dot = scale === 'auto' ? autoScale : scale;

  // One token per progressive display. Once it has played, the page updates without animation.
  const token = baud ? `${revealKey === undefined ? `page:${pageId(page)}` : `key:${String(revealKey)}`}@${baud}` : null;
  const [finished, setFinished] = useState<string | null>(null);
  const revealing = token !== null && finished !== token;

  // Cells drawn by the components on the screen (CellGrid with an origin), sent with the page.
  const [layers, setLayers] = useState<ReadonlyMap<string, ScreenLayer>>(() => new Map());
  const register = useCallback((id: string, layer: ScreenLayer | null) => {
    setLayers((current) => {
      const old = current.get(id);
      if (layer === null ? !old : old && sameLayer(old, layer)) return current;
      const next = new Map(current);
      if (layer === null) next.delete(id);
      else next.set(id, layer);
      return next;
    });
  }, []);
  const schedule = useMemo(
    () => (revealing && baud ? revealSchedule(withLayers(page, layers), baud) : null),
    [page, layers, baud, revealing],
  );
  const delayAt = useCallback(
    (row: number, col: number) => (col >= 0 && col < COLS ? schedule?.delays[row * COLS + col] : undefined),
    [schedule],
  );
  const lines = useMemo(() => pageToPlainText(page), [page]);

  const onRevealEndRef = useRef(onRevealEnd);
  useEffect(() => {
    onRevealEndRef.current = onRevealEnd;
  });
  // The duration can grow once the components have registered their cells: the end is counted from the start.
  const duration = schedule?.duration ?? 0;
  const startRef = useRef<{ token: string | null; at: number }>({ token: null, at: 0 });
  useEffect(() => {
    if (!revealing || token === null) return;
    if (startRef.current.token !== token) startRef.current = { token, at: Date.now() };
    const timer = setTimeout(
      () => {
        setFinished(token);
        onRevealEndRef.current?.();
      },
      prefersReducedMotion() ? 0 : Math.max(0, startRef.current.at + duration - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [token, revealing, duration]);

  const onCanvas = renderer === 'canvas';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shownCursor = cursor && cursor.row >= 0 && cursor.row < ROWS && cursor.col >= 0 && cursor.col < COLS ? cursor : null;
  const cursorRow = shownCursor?.row ?? null;
  const cursorCol = shownCursor?.col ?? null;
  useCanvasPage(canvasRef, onCanvas, page, palette, schedule, blink, cursorRow, cursorCol);
  const cursorRef = useRef<HTMLCanvasElement>(null);
  useCursorCell(cursorRef, page, palette, onCanvas ? null : cursorRow, onCanvas ? null : cursorCol);

  const cells = useMemo(
    () =>
      onCanvas
        ? null
        : page.cells.flatMap((row, r) =>
            row.map((cell, c) => {
              const index = r * COLS + c;
              return <CellView key={index} cell={cell} delay={schedule?.delays[index]} />;
            }),
          ),
    [onCanvas, page, schedule],
  );

  const vars = { '--vtx-px': `${dot}px`, '--vtx-border': border } as CSSProperties;
  const context = useMemo(
    () => ({ revealing: schedule !== null, palette, register, delayAt, revealId: token }),
    [schedule, palette, register, delayAt, token],
  );

  return (
    <figure
      ref={rootRef}
      className={cx(
        'vtx-screen',
        `vtx-palette-${palette}`,
        crt && 'vtx-crt',
        !blink && 'vtx-no-blink',
        schedule && 'vtx-revealing',
        className,
      )}
      style={{ ...vars, ...style }}
      aria-label={ariaLabel}
      {...rest}
    >
      <div className="vtx-sr-only">
        {lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
      <div className="vtx-display">
        {onCanvas ? (
          <canvas ref={canvasRef} className="vtx-canvas" width={SCREEN_WIDTH} height={SCREEN_HEIGHT} aria-hidden="true" />
        ) : (
          // A new token remounts the grid, which restarts the reveal animations.
          <div className="vtx-grid" key={token ?? 'static'} aria-hidden="true">
            {cells}
          </div>
        )}
        {!onCanvas && cursorRow !== null && cursorCol !== null && (
          <canvas
            ref={cursorRef}
            className="vtx-cursor"
            width={CELL_WIDTH}
            height={CELL_HEIGHT}
            aria-hidden="true"
            style={{ '--vtx-cursor-row': cursorRow, '--vtx-cursor-col': cursorCol } as CSSProperties}
          />
        )}
        {children !== undefined && (
          <div className="vtx-layer">
            <ScreenContext.Provider value={context}>{children}</ScreenContext.Provider>
          </div>
        )}
      </div>
    </figure>
  );
}
