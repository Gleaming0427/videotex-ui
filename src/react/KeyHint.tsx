'use client';

import { useMemo, type HTMLAttributes } from 'react';
import { FUNCTION_KEY_LABELS, type FunctionKeyName } from '../core/keys';
import { toColor, type ColorInput } from '../core/palette';
import { keyHintRegion } from '../core/regions';
import { CellGrid, gridArea, useScreen } from './cells';
import { cx } from './cx';

export interface KeyHintProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** The function key. */
  name: FunctionKeyName;
  /** What the key does here, written after its name: 'next page'. */
  children?: string;
  /** 'en' (default), 'fr' for the names printed on the Minitel, or your own names. */
  labels?: 'en' | 'fr' | Partial<Record<FunctionKeyName, string>>;
  /** Makes the hint a button that does what the key does. Without it, the hint is text. */
  onPress?: () => void;
  /** Color of the key name, shown in inverse. Default: 'green' for Send, like the key, else 'white'. */
  keyFg?: ColorInput;
  /** Color of the text. Default: 'cyan'. */
  fg?: ColorInput;
  /** Position on a Screen (ignored elsewhere). Default: row 24, column 0. */
  row?: number;
  col?: number;
}

/**
 * A function key hint, as at the bottom of Minitel pages: the key name in inverse, then what it does.
 * With `onPress` it is a button, so the page can be used with a mouse or a touch screen too.
 */
export function KeyHint({
  name,
  children = '',
  labels = 'en',
  onPress,
  keyFg = name === 'send' ? 'green' : 'white',
  fg = 'cyan',
  row = 24,
  col = 0,
  className,
  style,
  ...rest
}: KeyHintProps) {
  const screen = useScreen();
  const label = (typeof labels === 'string' ? FUNCTION_KEY_LABELS[labels] : { ...FUNCTION_KEY_LABELS.en, ...labels })[name];
  const region = useMemo(
    () => (screen ? keyHintRegion(label, children, row, col, { keyFg, fg }) : null),
    [screen, label, children, row, col, keyFg, fg],
  );
  const Element = onPress ? 'button' : 'p';
  const buttonProps = onPress ? ({ type: 'button', onClick: onPress } as const) : {};

  if (!region) {
    return (
      <Element className={cx('vtx-ui', 'vtx-key-hint', className)} style={style} {...buttonProps} {...rest}>
        <kbd className={cx('vtx-key-hint-key', 'vtx-fg-0', `vtx-bg-${toColor(keyFg)}`)}>{label}</kbd>
        {children && (
          <>
            {' '}
            <span className={`vtx-fg-${toColor(fg)}`}>{children}</span>
          </>
        )}
      </Element>
    );
  }

  return (
    <Element
      className={className}
      style={{ ...gridArea(region.top, region.left, 1, region.cells[0]?.length ?? 0), ...style }}
      {...buttonProps}
      {...rest}
    >
      <span className="vtx-sr-only">{children ? `${label}: ${children}` : label}</span>
      <CellGrid cells={region.cells} origin={region} />
    </Element>
  );
}
