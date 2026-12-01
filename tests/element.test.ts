// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import { encodeVideotex } from '../src/core/videotex';
import { defineVideotexScreen, type VideotexScreenElement } from '../src/element';

beforeAll(() => {
  // jsdom has no 2D canvas: the element then only keeps the text.
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  defineVideotexScreen();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const create = (attributes: Record<string, string> = {}) => {
  const element = document.createElement('videotex-screen') as VideotexScreenElement;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  document.body.append(element);
  return element;
};
const lines = (element: VideotexScreenElement) => [...element.shadowRoot!.querySelectorAll('.text p')].map((p) => p.textContent);
const hello = new PageBuilder().moveTo(3, 2).print('HELLO').build();

describe('<videotex-screen>', () => {
  it('is a named figure with the text of its page for screen readers, over a hidden canvas', () => {
    const element = create();
    expect(element.getAttribute('role')).toBe('figure');
    expect(element.getAttribute('aria-label')).toBe('Videotex screen');
    element.page = hello;
    expect(lines(element)).toEqual(['HELLO']);
    expect(element.shadowRoot!.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps a label and a role given by the page', () => {
    const element = create({ role: 'img', 'aria-label': 'Weather' });
    expect([element.getAttribute('role'), element.getAttribute('aria-label')]).toEqual(['img', 'Weather']);
  });

  it('draws a stream written in parts, and starts again after clear()', () => {
    const element = create();
    element.write('\x1f\x45\x41AB');
    element.write(Uint8Array.from([0x1f, 0x46]));
    element.write('\x41CD');
    expect(lines(element)).toEqual(['AB', 'CD']);
    element.clear();
    expect(lines(element)).toEqual([]);
    element.write('\x1f\x41\x41EF');
    expect(lines(element)).toEqual(['EF']);
  });

  it('loads a .vdt file from src, and tells when it is shown', async () => {
    const body = Uint8Array.from(encodeVideotex(hello)).buffer;
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body));
    const element = create();
    const loaded = new Promise((resolve) => element.addEventListener('load', resolve));
    element.setAttribute('src', '/pages/hello.vdt');
    await loaded;
    expect(fetch).toHaveBeenCalledWith('/pages/hello.vdt');
    expect(lines(element)).toEqual(['HELLO']);
  });

  it('reports a file it cannot load', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }));
    const element = create();
    const failed = new Promise<Event>((resolve) => element.addEventListener('error', resolve));
    element.setAttribute('src', '/missing.vdt');
    expect((await failed) instanceof CustomEvent).toBe(true);
  });

  it('sets the size of the canvas from scale: CSS pixels per dot', () => {
    const element = create({ scale: '3' });
    const canvas = element.shadowRoot!.querySelector('canvas')!;
    expect([canvas.width, canvas.height]).toEqual([320, 250]);
    expect([canvas.style.width, canvas.style.height]).toEqual(['960px', '750px']);
  });

  it('is registered once, under the name given', () => {
    defineVideotexScreen();
    defineVideotexScreen('minitel-screen');
    expect(customElements.get('videotex-screen')).toBeDefined();
    expect(customElements.get('minitel-screen')).toBeDefined();
  });
});
