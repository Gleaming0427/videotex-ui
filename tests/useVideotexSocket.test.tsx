// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageToText, type Page } from '../src/core/page';
import { useVideotexSocket, type VideotexSocketLike, type VideotexSocketOptions } from '../src/react/useVideotexSocket';
import { VideotexTerminal } from '../src/react/VideotexTerminal';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

class FakeSocket implements VideotexSocketLike {
  binaryType: BinaryType = 'blob';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  sent: (string | ArrayBufferLike | ArrayBufferView)[] = [];
  closed = false;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  send(data: string | ArrayBufferLike | ArrayBufferView) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.(new Event('open'));
  }
  receive(data: string | ArrayBuffer) {
    this.onmessage?.(new MessageEvent('message', { data }));
  }
}

function connect(options: VideotexSocketOptions = {}) {
  const sockets: FakeSocket[] = [];
  const createSocket = (url: string) => {
    const socket = new FakeSocket(url);
    sockets.push(socket);
    return socket;
  };
  const hook = renderHook(({ url }: { url: string | null }) => useVideotexSocket(url, { createSocket, ...options }), {
    initialProps: { url: 'wss://service.test' as string | null },
  });
  return { hook, sockets };
}

const row = (page: Page, n: number) => pageToText(page).split('\n')[n]!;
const key = (k: string) => ({ key: k, defaultPrevented: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} }) as unknown as KeyboardEvent;

describe('useVideotexSocket', () => {
  it('connects, then draws what the service sends', () => {
    const { hook, sockets } = connect({ baud: false });
    expect(hook.result.current.status).toBe('connecting');
    act(() => sockets[0]!.open());
    expect(hook.result.current.status).toBe('open');
    act(() => sockets[0]!.receive('\x0c\x1f\x43\x43HELLO'));
    expect(row(hook.result.current.page, 3).slice(2, 7)).toBe('HELLO');
    // Binary frames too, and a sequence cut between two messages.
    act(() => sockets[0]!.receive(Uint8Array.from([0x1f, 0x45]).buffer));
    act(() => sockets[0]!.receive(Uint8Array.from([0x41, 0x57]).buffer));
    expect(row(hook.result.current.page, 5).slice(0, 1)).toBe('W');
  });

  it('draws at 1,200 baud by default: about 120 characters a second', () => {
    vi.useFakeTimers();
    const { hook, sockets } = connect();
    act(() => sockets[0]!.receive(`\x1f\x41\x41${'X'.repeat(40)}`));
    act(() => vi.advanceTimersByTime(200));
    const shown = () => (row(hook.result.current.page, 1).match(/X/g) ?? []).length;
    expect(shown()).toBeGreaterThanOrEqual(18);
    expect(shown()).toBeLessThanOrEqual(24);
    act(() => vi.advanceTimersByTime(400));
    expect(shown()).toBe(40);
  });

  it('sends function keys, text and typed keys as a Minitel keyboard', () => {
    const { hook, sockets } = connect({ baud: false });
    const socket = sockets[0]!;
    act(() => hook.result.current.sendKey('send'));
    act(() => hook.result.current.sendText('é1'));
    act(() => hook.result.current.onKeyDown(key('a')));
    act(() => hook.result.current.onKeyDown(key('Enter')));
    expect(socket.sent).toEqual(['\x13A', '\x19Be1', 'a']);
  });

  it('can send binary frames and echo what is typed', () => {
    const { hook, sockets } = connect({ baud: false, sendAs: 'binary', localEcho: true });
    act(() => sockets[0]!.receive('\x1f\x42\x41'));
    act(() => hook.result.current.sendText('OK'));
    expect([...(sockets[0]!.sent[0] as Uint8Array)]).toEqual([0x4f, 0x4b]);
    expect(row(hook.result.current.page, 2).slice(0, 2)).toBe('OK');
  });

  it('closes the socket when the address changes or goes, and starts a new screen', () => {
    const { hook, sockets } = connect({ baud: false });
    act(() => sockets[0]!.receive('\x1f\x41\x41OLD'));
    hook.rerender({ url: 'wss://other.test' });
    expect(sockets[0]!.closed).toBe(true);
    expect(sockets[1]!.url).toBe('wss://other.test');
    expect(row(hook.result.current.page, 1).trim()).toBe('');
    hook.rerender({ url: null });
    expect(sockets[1]!.closed).toBe(true);
    expect(hook.result.current.status).toBe('idle');
  });

  it('reports errors and closing', () => {
    const { hook, sockets } = connect();
    act(() => sockets[0]!.onerror?.(new Event('error')));
    act(() => sockets[0]!.onclose?.(new CloseEvent('close')));
    expect(hook.result.current.status).toBe('error');
  });
});

describe('useVideotexSocket: what a Minitel does on its own', () => {
  it('answers the cursor position and identification requests, and rings', () => {
    const onBeep = vi.fn();
    const { hook, sockets } = connect({ baud: false, onBeep, identity: 'Bu0' });
    act(() => sockets[0]!.receive('\x1f\x45\x59\x1b\x61'));
    act(() => sockets[0]!.receive('\x1b\x39\x7b\x07'));
    expect(sockets[0]!.sent).toEqual(['\x1f\x45\x59', '\x01Bu0\x04']);
    expect(onBeep).toHaveBeenCalledOnce();
    expect(hook.result.current.status).toBe('connecting');
  });

  it('gives the cursor while the service shows it', () => {
    const { hook, sockets } = connect({ baud: false });
    expect(hook.result.current.cursor).toBeNull();
    act(() => sockets[0]!.receive('\x1f\x4c\x43\x11AB'));
    expect(hook.result.current.cursor).toEqual({ row: 12, col: 4, visible: true });
    act(() => sockets[0]!.receive('\x14'));
    expect(hook.result.current.cursor).toBeNull();
  });
});

describe('useVideotexSocket: the input over the screen', () => {
  function setup() {
    const sockets: FakeSocket[] = [];
    function Input() {
      const service = useVideotexSocket('wss://service.test', {
        baud: false,
        createSocket: (url) => {
          const socket = new FakeSocket(url);
          sockets.push(socket);
          return socket;
        },
      });
      return <input aria-label="Type" {...service.inputProps} />;
    }
    const view = render(<Input />);
    const input = view.getByRole('textbox', { name: 'Type' }) as HTMLInputElement;
    return { input, sent: () => sockets[0]!.sent };
  }
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    fireEvent.input(input);
  };

  it('sends what is typed, and keeps the input ready for more', () => {
    const { input, sent } = setup();
    fireEvent.focus(input);
    expect(input.value).toBe(' ');
    type(input, ' ab');
    type(input, ' é');
    expect(sent()).toEqual(['ab', '\x19Be']);
    expect(input.value).toBe(' ');
    expect(input.hasAttribute('data-vtx-field')).toBe(true);
  });

  it('sends a deletion as Correction, even when the input looks empty', () => {
    const { input, sent } = setup();
    fireEvent.focus(input);
    type(input, '');
    expect(sent()).toEqual(['\x13G']);
    expect(input.value).toBe(' ');
  });

  it('follows a phone keyboard while it composes a word', () => {
    const { input, sent } = setup();
    fireEvent.focus(input);
    fireEvent.compositionStart(input);
    type(input, ' te');
    type(input, ' teh');
    // The keyboard corrects the word: two letters go, two come.
    type(input, ' the');
    fireEvent.compositionEnd(input);
    expect(sent()).toEqual(['te', 'h', '\x13G', '\x13G', 'he']);
    expect(input.value).toBe(' ');
  });
});

describe('VideotexTerminal', () => {
  it('lays an input over the screen, shows the keys, and says how the connection goes', () => {
    const sockets: FakeSocket[] = [];
    const onStatusChange = vi.fn();
    const view = render(
      <VideotexTerminal
        url="wss://service.test"
        onStatusChange={onStatusChange}
        options={{
          baud: false,
          createSocket: (url) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
          },
        }}
      />,
    );
    expect(view.getByRole('figure', { name: 'Videotex service' })).toBeTruthy();
    expect(view.getByRole('textbox', { name: 'Type to the service' }).className).toBe('vtx-terminal-input');
    expect(view.getByRole('group', { name: 'Function keys' })).toBeTruthy();
    act(() => sockets[0]!.open());
    expect(view.getByRole('status').textContent).toBe('Connected');
    expect(onStatusChange.mock.calls.map(([status]) => status)).toEqual(['connecting', 'open']);
    fireEvent.click(view.getByRole('button', { name: 'Send' }));
    expect(sockets[0]!.sent).toEqual(['\x13A']);
  });
});
