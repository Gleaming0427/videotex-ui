'use client';

import { useEffect, useRef } from 'react';
import { cx } from './cx';
import { FunctionKeys, type FunctionKeysProps } from './FunctionKeys';
import { Screen, type ScreenProps } from './Screen';
import { useVideotexSocket, type VideotexSocketOptions, type VideotexSocketStatus } from './useVideotexSocket';

export interface VideotexTerminalProps
  extends Omit<ScreenProps, 'page' | 'children' | 'cursor' | 'baud' | 'revealKey' | 'onRevealEnd'> {
  /** Address of the service, `wss://…` (or `ws://` from a page served over http). `null` stays disconnected. */
  url: string | null;
  /** Options of `useVideotexSocket`: speed, frames, echo, bell, identification. */
  options?: VideotexSocketOptions;
  /** Shows the function keys under the screen, with their keyboard shortcuts. Default: true. */
  keys?: boolean;
  /** Labels of the keys: 'en' (default), 'fr' or your own. */
  labels?: FunctionKeysProps['labels'];
  /** Layout of the keys. Default: 'faithful'. */
  layout?: FunctionKeysProps['layout'];
  /** Accessible name of the input laid over the screen. Default: 'Type to the service'. */
  inputLabel?: string;
  /** Called when the connection opens, closes or fails. */
  onStatusChange?: (status: VideotexSocketStatus) => void;
}

const STATUS_TEXT: Readonly<Record<VideotexSocketStatus, string>> = {
  idle: '',
  connecting: 'Connecting',
  open: 'Connected',
  closed: 'Connection closed',
  error: 'Connection failed',
};

/**
 * A Minitel connected to a Videotex service: the screen, with its cursor, and the function keys. Tap or click
 * the screen, then type: an input laid over it sends the characters, and brings up the keyboard of a phone.
 */
export function VideotexTerminal({
  url,
  options,
  keys = true,
  labels,
  layout,
  inputLabel = 'Type to the service',
  onStatusChange,
  className,
  'aria-label': ariaLabel = 'Videotex service',
  ...screenProps
}: VideotexTerminalProps) {
  const service = useVideotexSocket(url, options);
  const onStatus = useRef(onStatusChange);
  useEffect(() => {
    onStatus.current = onStatusChange;
  });
  useEffect(() => {
    onStatus.current?.(service.status);
  }, [service.status]);

  return (
    <div className={cx('vtx-terminal', className)}>
      <div className="vtx-terminal-screen">
        <Screen {...screenProps} page={service.page} cursor={service.cursor} aria-label={ariaLabel} />
        <input className="vtx-terminal-input" aria-label={inputLabel} {...service.inputProps} />
      </div>
      {keys && <FunctionKeys shortcuts labels={labels} layout={layout} onKey={service.sendKey} />}
      <p className="vtx-sr-only" role="status">
        {STATUS_TEXT[service.status]}
      </p>
    </div>
  );
}
