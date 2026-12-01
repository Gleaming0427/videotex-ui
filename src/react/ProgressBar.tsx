'use client';

import { useMemo, type CSSProperties, type HTMLAttributes } from 'react';
import { toColor, type ColorInput } from '../core/palette';
import { progressPercent, progressRegion, progressSteps } from '../core/regions';
import { CellGrid, gridArea, useScreen } from './cells';
import { cx } from './cx';

export interface ProgressBarProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Accessible name: what is in progress. */
  label: string;
  value: number;
  /** Default: 100. */
  max?: number;
  /** Width of the bar in cells. It moves by half a cell. Default: 20. */
  width?: number;
  /** Color of the filled part. Default: 'green'. */
  fg?: ColorInput;
  /** Color of the rest of the bar. Default: 'blue'. */
  bg?: ColorInput;
  /** Writes the percentage after the bar (5 more cells on a screen). Default: false. */
  showValue?: boolean;
  /** Default: 'white'. */
  valueFg?: ColorInput;
  /** Position on a Screen (ignored elsewhere). */
  row?: number;
  col?: number;
}

/** A progress bar drawn with mosaic characters, two steps per cell. */
export function ProgressBar({
  label,
  value,
  max = 100,
  width = 20,
  fg = 'green',
  bg = 'blue',
  showValue = false,
  valueFg = 'white',
  row = 1,
  col = 0,
  className,
  style,
  ...rest
}: ProgressBarProps) {
  const screen = useScreen();
  const region = useMemo(
    () => (screen ? progressRegion(value, max, row, col, width, { fg, bg, showValue, valueFg }) : null),
    [screen, value, max, row, col, width, fg, bg, showValue, valueFg],
  );
  const percent = progressPercent(value, max);
  const aria = {
    role: 'progressbar',
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': max > 0 ? max : 100,
    'aria-valuenow': max > 0 && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0,
  } as const;

  if (!region) {
    // The same steps as on a screen: half a cell at a time.
    const cells = Math.max(1, Math.floor(width));
    const filled = (progressSteps(value, max, cells) / (cells * 2)) * 100;
    return (
      <div
        className={cx('vtx-ui', 'vtx-progress', className)}
        style={{ '--vtx-progress-size': cells, ...style } as CSSProperties}
        {...aria}
        {...rest}
      >
        <span className={cx('vtx-progress-track', `vtx-bg-${toColor(bg)}`)}>
          <span className={cx('vtx-progress-fill', `vtx-bg-${toColor(fg)}`)} style={{ width: `${filled}%` }} />
        </span>
        {showValue && <span className={`vtx-fg-${toColor(valueFg)}`}>{percent}%</span>}
      </div>
    );
  }

  return (
    <div className={className} style={{ ...gridArea(region.top, region.left, 1, region.cells[0]?.length ?? 0), ...style }} {...aria} {...rest}>
      <CellGrid cells={region.cells} origin={region} />
    </div>
  );
}
