'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { functionKeyBytes, type FunctionKeyName } from '../core/keys';
import { createPage, type Page } from '../core/page';
import { keyboardBytes, VideotexDecoder } from '../core/videotex';

export type VideotexSocketStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

/** What `useVideotexSocket` needs from a WebSocket. */
export interface VideotexSocketLike {
  binaryType: BinaryType;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: string | ArrayBufferLike | ArrayBufferView): void;
  close(): void;
}

export interface VideotexSocketOptions {
  /**
   * Draws what arrives at this speed, like a Minitel line (10 bits per character), so pages build up as
   * on a Minitel. `false` draws it as it comes. Default: 1200.
   */
  baud?: number | false;
  /**
   * How keys go to the service: 'text' frames with one character per byte, as most Minitel services and
   * MiEdit's emulator expect, or 'binary' frames. Default: 'text'.
   */
  sendAs?: 'text' | 'binary';
  /** Shows what is typed without waiting for the service to send it back. Default: false. */
  localEcho?: boolean;
  /** WebSocket subprotocols. */
  protocols?: string | string[];
  /** Makes the socket, for tests or another transport. Default: `new WebSocket(url, protocols)`. */
  createSocket?: (url: string, protocols?: string | string[]) => VideotexSocketLike;
}

export interface VideotexSocket {
  /** The screen, to give to `Screen`. */
  readonly page: Page;
  readonly status: VideotexSocketStatus;
  /** Sends a function key: SEP then its code. Give it to `FunctionKeys` as `onKey`. */
  sendKey(key: FunctionKeyName): void;
  /** Sends text as a Minitel keyboard would; characters it cannot send are left out. */
  sendText(text: string): void;
  /** Sends bytes as they are. */
  sendBytes(bytes: Uint8Array): void;
  /**
   * Sends the characters typed while an element has the focus: put it on the element around the screen
   * (with `tabIndex={0}`). Function keys are left to `FunctionKeys`.
   */
  onKeyDown(event: KeyboardEvent): void;
  close(): void;
}

/** How often paced bytes are drawn, in milliseconds. */
const TICK_MS = 40;

/**
 * Connects a screen to a Videotex service over a WebSocket. What the service sends is drawn as a Minitel
 * 1B would; keys and text go back as a Minitel keyboard sends them. `url` null stays disconnected.
 *
 * ```tsx
 * const service = useVideotexSocket('wss://example.org/minitel');
 * <div tabIndex={0} onKeyDown={service.onKeyDown}><Screen page={service.page} /></div>
 * <FunctionKeys shortcuts onKey={service.sendKey} />
 * ```
 */
export function useVideotexSocket(url: string | null, options: VideotexSocketOptions = {}): VideotexSocket {
  const { baud = 1200, sendAs = 'text', localEcho = false, protocols, createSocket } = options;
  const [page, setPage] = useState<Page>(() => createPage());
  const [status, setStatus] = useState<VideotexSocketStatus>(url ? 'connecting' : 'idle');
  const socketRef = useRef<VideotexSocketLike | null>(null);
  const decoderRef = useRef<VideotexDecoder | null>(null);
  const queueRef = useRef<Uint8Array[]>([]);
  // Read when needed, so that changing them does not reconnect.
  const latest = useRef({ baud, sendAs, localEcho, createSocket });
  useEffect(() => {
    latest.current = { baud, sendAs, localEcho, createSocket };
  });
  const protocolKey = JSON.stringify(protocols ?? null);

  useEffect(() => {
    if (!url) {
      setStatus('idle');
      return;
    }
    const decoder = new VideotexDecoder();
    decoderRef.current = decoder;
    queueRef.current = [];
    setPage(decoder.page);
    setStatus('connecting');
    const subprotocols = JSON.parse(protocolKey) as string | string[] | null;
    const make = latest.current.createSocket ?? ((u, p) => new WebSocket(u, p) as VideotexSocketLike);
    let socket: VideotexSocketLike;
    try {
      socket = make(url, subprotocols ?? undefined);
    } catch {
      setStatus('error');
      return;
    }
    socket.binaryType = 'arraybuffer';
    socketRef.current = socket;

    // Paced drawing: a budget of characters grows with time, at 10 bits per character.
    let budget = 0;
    let last = Date.now();
    const drain = () => {
      const speed = latest.current.baud;
      const now = Date.now();
      budget = speed ? Math.min(budget + ((now - last) * speed) / 10000, speed / 10) : Infinity;
      last = now;
      let drawn = false;
      while (queueRef.current.length > 0 && budget >= 1) {
        const head = queueRef.current[0]!;
        const count = Math.min(head.length, Math.floor(budget));
        decoder.write(head.subarray(0, count));
        budget -= count;
        drawn = true;
        if (count === head.length) queueRef.current.shift();
        else queueRef.current[0] = head.subarray(count);
      }
      if (drawn) setPage(decoder.page);
    };
    const timer = setInterval(drain, TICK_MS);

    socket.onopen = () => setStatus('open');
    socket.onerror = () => setStatus('error');
    socket.onclose = () => setStatus((current) => (current === 'error' ? current : 'closed'));
    socket.onmessage = (event) => {
      const data = event.data as unknown;
      const bytes =
        typeof data === 'string'
          ? Uint8Array.from(data, (c) => c.charCodeAt(0) & 0xff)
          : data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : null;
      if (!bytes) return;
      queueRef.current.push(bytes);
      if (!latest.current.baud) drain();
    };

    return () => {
      clearInterval(timer);
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      socket.close();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [url, protocolKey]);

  const sendBytes = useCallback((bytes: Uint8Array) => {
    const socket = socketRef.current;
    if (!socket || bytes.length === 0) return;
    if (latest.current.sendAs === 'binary') socket.send(bytes);
    else socket.send(String.fromCharCode(...bytes));
  }, []);

  const sendText = useCallback(
    (text: string) => {
      const bytes = keyboardBytes(text);
      sendBytes(bytes);
      const decoder = decoderRef.current;
      if (latest.current.localEcho && decoder && bytes.length > 0) setPage(decoder.write(bytes));
    },
    [sendBytes],
  );

  const sendKey = useCallback((key: FunctionKeyName) => sendBytes(functionKeyBytes(key)), [sendBytes]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      // One character: a letter, a digit, a sign, or an accented letter from a dead key.
      if ([...event.key].length !== 1) return;
      event.preventDefault();
      sendText(event.key);
    },
    [sendText],
  );

  const close = useCallback(() => socketRef.current?.close(), []);

  return { page, status, sendKey, sendText, sendBytes, onKeyDown, close };
}
