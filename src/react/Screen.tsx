'use client';

import {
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
import { COLS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../core/grid';
import { pageToPlainText, type Page } from '../core/page';
import type { PaletteName } from '../core/palette';
import { hasBlinking } from '../core/render';
import { revealSchedule, type RevealSchedule } from '../core/reveal';
import { CellView, ScreenContext } from './cells';
import { cx } from './cx';
import { drawPage } from './pageCanvas';

export interface ScreenProps extends HTMLAttributes<HTMLElement> {
  /** The page to show, usually made with `PageBuilder`. */
  page: Page;
  /**
   * Components placed on the grid, such as `Title`, `Menu` or `InputField` with `row` and `col`.
   * They are hidden while the page is drawn progressively.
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

/** Draws the page in the canvas: progressively while `schedule` is set, then with blinking. */
function useCanvasPage(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  enabled: boolean,
  page: Page,
  palette: PaletteName,
  schedule: RevealSchedule | null,
  blink: boolean,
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
      drawPage(canvas, page, { palette });
      if (blink && !reduced && hasBlinking(page)) {
        // Half a period on, half off, like the vtx-blink animation.
        let on = true;
        timer = setInterval(() => {
          on = !on;
          drawPage(canvas, page, { palette, blinkOn: on });
        }, 1000);
      }
    }
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, [canvasRef, enabled, page, palette, schedule, blink]);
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
  const schedule = useMemo(
    () => (revealing && baud ? revealSchedule(page, baud) : null),
    [page, baud, revealing],
  );
  const lines = useMemo(() => pageToPlainText(page), [page]);

  const onRevealEndRef = useRef(onRevealEnd);
  const durationRef = useRef(0);
  useEffect(() => {
    onRevealEndRef.current = onRevealEnd;
    durationRef.current = schedule?.duration ?? 0;
  });
  useEffect(() => {
    if (!revealing || token === null) return;
    const timer = setTimeout(
      () => {
        setFinished(token);
        onRevealEndRef.current?.();
      },
      prefersReducedMotion() ? 0 : durationRef.current,
    );
    return () => clearTimeout(timer);
  }, [token, revealing]);

  const onCanvas = renderer === 'canvas';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useCanvasPage(canvasRef, onCanvas, page, palette, schedule, blink);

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
  const context = useMemo(() => ({ revealing: schedule !== null, palette }), [schedule, palette]);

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
        {children !== undefined && (
          <div className="vtx-layer">
            <ScreenContext.Provider value={context}>{children}</ScreenContext.Provider>
          </div>
        )}
      </div>
    </figure>
  );
}
