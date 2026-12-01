'use client';

import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type SyntheticEvent,
  type TextareaHTMLAttributes,
} from 'react';
import { toColor, type ColorInput } from '../core/palette';
import { textAreaRegion } from '../core/regions';
import { CellGrid, CollectorContext, gridArea, useScreen } from './cells';
import { cx } from './cx';

type NativeTextAreaProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'defaultValue' | 'onChange' | 'onSubmit' | 'rows' | 'cols' | 'autoFocus' | 'children'
>;

export interface TextAreaProps extends NativeTextAreaProps {
  /** Accessible name, since the visible label usually sits in the page text. */
  label: string;
  /** Characters per line. */
  width: number;
  /** Number of lines. The value holds at most `width × rows` characters. */
  rows: number;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Called on Enter. Without it, Enter is left to FunctionKeys (Send). */
  onSubmit?: (value: string) => void;
  /** Default: 'white'. */
  fg?: ColorInput;
  bg?: ColorInput;
  /** Shown in empty positions. Default: '.' */
  placeholderChar?: string;
  /** Takes the focus when shown; on a screen, once the progressive display has ended. */
  autoFocus?: boolean;
  /** Position of the first line on a Screen (ignored elsewhere). */
  row?: number;
  col?: number;
}

/** Line breaks are not part of a Videotex input zone: a pasted one becomes a space. */
const clean = (text: string, limit: number) => [...text.replace(/\r\n?|\n/g, ' ')].slice(0, limit).join('');

/**
 * A multi-line input zone, as for a message: the text goes on to the next line when one is full,
 * character by character. On a screen it is drawn with cells over a transparent native textarea, and the
 * arrow keys move up and down by one line of the zone. Enter never adds a line: it is left to
 * FunctionKeys (Send), or calls `onSubmit`.
 */
export function TextArea({
  label,
  width,
  rows,
  value: controlled,
  defaultValue = '',
  onChange,
  onSubmit,
  fg = 'white',
  bg,
  placeholderChar = '.',
  autoFocus = false,
  row = 1,
  col = 0,
  className,
  style,
  onKeyDown,
  onFocus,
  onBlur,
  onSelect,
  ...rest
}: TextAreaProps) {
  const screen = useScreen();
  const ref = useRef<HTMLTextAreaElement>(null);
  const limit = Math.max(0, Math.floor(width) * Math.floor(rows));
  const [uncontrolled, setUncontrolled] = useState(() => clean(defaultValue, limit));
  const value = controlled ?? uncontrolled;
  const collector = useContext(CollectorContext);
  if (collector && screen) {
    const name = typeof rest.name === 'string' && rest.name ? rest.name : label;
    collector.field({
      name,
      top: row,
      left: col,
      width: Math.floor(width),
      rows: Math.floor(rows),
      value,
      digits: false,
      draw: (v) => textAreaRegion(v, width, rows, row, col, { fg, bg, placeholder: placeholderChar }),
    });
  }
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(value.length);
  const revealing = screen?.revealing ?? false;

  useEffect(() => {
    if (autoFocus && !revealing) ref.current?.focus({ preventScroll: true });
  }, [autoFocus, revealing]);

  // Enter would add a line break before any keydown handler could tell: cancel only that insertion,
  // so the keydown still reaches FunctionKeys.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const refuseBreaks = (event: InputEvent) => {
      if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') event.preventDefault();
    };
    element.addEventListener('beforeinput', refuseBreaks);
    return () => element.removeEventListener('beforeinput', refuseBreaks);
  }, []);

  const change = (next: string) => {
    const text = clean(next, limit);
    if (controlled === undefined) setUncontrolled(text);
    onChange?.(text);
  };
  const trackCaret = (event: SyntheticEvent<HTMLTextAreaElement>) => {
    setCaret(event.currentTarget.selectionStart ?? event.currentTarget.value.length);
  };

  const region = useMemo(
    () =>
      screen
        ? textAreaRegion(value, width, rows, row, col, {
            fg,
            bg,
            placeholder: placeholderChar,
            // The value can change from outside (cleared once sent): the cursor never goes past its end.
            cursor: focused ? Math.min(caret, value.length, limit - 1) : null,
          })
        : null,
    [screen, value, width, rows, row, col, fg, bg, placeholderChar, focused, caret, limit],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Enter' && onSubmit) {
      event.preventDefault();
      onSubmit(value);
    } else if (region && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      // The hidden textarea wraps lines its own way: move by one line of the zone instead.
      event.preventDefault();
      const element = event.currentTarget;
      const from = element.selectionStart ?? value.length;
      const to = event.key === 'ArrowUp' ? from - Math.floor(width) : from + Math.floor(width);
      const next = Math.max(0, Math.min(value.length, to));
      element.setSelectionRange(next, next);
      setCaret(next);
    }
  };

  const textarea = (
    <textarea
      ref={ref}
      aria-label={label}
      data-vtx-field={screen ? '' : undefined}
      value={value}
      maxLength={limit}
      rows={Math.max(1, Math.floor(rows))}
      cols={Math.max(1, Math.floor(width))}
      autoComplete="off"
      spellCheck={false}
      className={
        region
          ? 'vtx-field-input'
          : cx('vtx-ui', 'vtx-field', 'vtx-textarea', `vtx-fg-${toColor(fg)}`, bg !== undefined && `vtx-bg-${toColor(bg)}`, className)
      }
      style={region ? undefined : ({ '--vtx-field-size': width, '--vtx-field-rows': rows, ...style } as CSSProperties)}
      onChange={(event) => {
        change(event.target.value);
        trackCaret(event);
      }}
      onKeyDown={handleKeyDown}
      onSelect={(event) => {
        trackCaret(event);
        onSelect?.(event);
      }}
      onFocus={(event) => {
        setFocused(true);
        trackCaret(event);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      {...rest}
    />
  );

  if (!region) return textarea;

  return (
    <span
      className={cx('vtx-field-on-screen', className)}
      style={{ ...gridArea(region.top, region.left, region.cells.length, region.cells[0]?.length ?? 0), ...style }}
    >
      <CellGrid cells={region.cells} origin={region} />
      {textarea}
    </span>
  );
}
