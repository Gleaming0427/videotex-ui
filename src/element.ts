// <videotex-screen>: a Videotex screen as a custom element, without React, for any framework or none.
//
//   import { defineVideotexScreen } from 'videotex-ui/element';
//   defineVideotexScreen();
//   <videotex-screen src="home.vdt" baud="1200"></videotex-screen>
//
// It draws on a canvas with the pixel-exact renderer, and keeps the text of the page for screen readers.
import { SCREEN_HEIGHT, SCREEN_WIDTH } from './core/grid';
import { createPage, pageToPlainText, type Page } from './core/page';
import type { PaletteName } from './core/palette';
import { hasBlinking, renderPage, type RenderPageOptions } from './core/render';
import { revealSchedule } from './core/reveal';
import { decodeVideotex, VideotexDecoder } from './core/videotex';

/** The element's own properties and methods, on top of HTMLElement. */
export interface VideotexScreenElement extends HTMLElement {
  /** The page shown. Setting it draws it, progressively when `baud` is set. */
  page: Page;
  /**
   * Adds bytes to a stream drawn on the screen, as they come (from a WebSocket, for example). A stream
   * goes on from the previous `write`; setting `page`, `src` or calling `clear` starts a new one. The
   * stream's cursor shows when the stream turns it on (code 0x11).
   */
  write(data: Uint8Array | ArrayBuffer | string): void;
  /** A blank screen, and a new stream. */
  clear(): void;
}

const STYLE = `
:host { display: block; }
:host([hidden]) { display: none; }
canvas { display: block; margin: 0 auto; image-rendering: pixelated; image-rendering: crisp-edges; }
.text { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.text p { margin: 0; }
`;

/** Blinking period: half on, half off, as the vtx-blink animation of the stylesheet. */
const BLINK_MS = 1000;

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function createElementClass(): CustomElementConstructor {
  return class VideotexScreen extends HTMLElement implements VideotexScreenElement {
    static observedAttributes = ['src', 'palette', 'scale', 'blink'];

    #page: Page = createPage();
    #decoder: VideotexDecoder | null = null;
    readonly #canvas: HTMLCanvasElement;
    readonly #text: HTMLDivElement;
    #frame = 0;
    #timer: ReturnType<typeof setInterval> | undefined;
    #resize: ResizeObserver | null = null;
    /** Bumped by each `src`, so that an older load that ends later is ignored. */
    #loading = 0;

    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = STYLE;
      this.#text = document.createElement('div');
      this.#text.className = 'text';
      this.#canvas = document.createElement('canvas');
      this.#canvas.width = SCREEN_WIDTH;
      this.#canvas.height = SCREEN_HEIGHT;
      this.#canvas.setAttribute('aria-hidden', 'true');
      root.append(style, this.#text, this.#canvas);
    }

    connectedCallback(): void {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'figure');
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Videotex screen');
      if (typeof ResizeObserver !== 'undefined') {
        this.#resize = new ResizeObserver(() => this.#fit());
        this.#resize.observe(this);
      }
      this.#fit();
      this.#show(false);
    }

    disconnectedCallback(): void {
      this.#stop();
      this.#resize?.disconnect();
      this.#resize = null;
    }

    attributeChangedCallback(name: string, old: string | null, value: string | null): void {
      if (old === value) return;
      if (name === 'src') {
        if (value) void this.#load(value);
      } else if (name === 'scale') this.#fit();
      else if (this.isConnected) this.#show(false);
    }

    get page(): Page {
      return this.#page;
    }

    set page(page: Page) {
      this.#decoder = null;
      this.#setPage(page, true);
    }

    write(data: Uint8Array | ArrayBuffer | string): void {
      this.#decoder ??= new VideotexDecoder();
      this.#setPage(this.#decoder.write(data), false);
    }

    clear(): void {
      this.#decoder = null;
      this.#setPage(createPage(), false);
    }

    async #load(src: string): Promise<void> {
      const ticket = ++this.#loading;
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`${src}: HTTP ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (ticket !== this.#loading) return;
        this.#decoder = null;
        this.#setPage(decodeVideotex(bytes), true);
        this.dispatchEvent(new Event('load'));
      } catch (error) {
        if (ticket === this.#loading) this.dispatchEvent(new CustomEvent('error', { detail: error }));
      }
    }

    #setPage(page: Page, reveal: boolean): void {
      this.#page = page;
      const lines = pageToPlainText(page);
      this.#text.replaceChildren(
        ...lines.map((line) => {
          const p = document.createElement('p');
          p.textContent = line;
          return p;
        }),
      );
      if (this.isConnected) this.#show(reveal);
    }

    /** CSS pixels per dot: the `scale` attribute, or the largest whole number that fits the width. */
    #fit(): void {
      const fixed = Number(this.getAttribute('scale'));
      let scale = fixed > 0 ? fixed : 2;
      if (!(fixed > 0) && this.clientWidth > 0) {
        const raw = this.clientWidth / SCREEN_WIDTH;
        scale = raw >= 1 ? Math.floor(raw) : raw;
      }
      this.#canvas.style.width = `${SCREEN_WIDTH * scale}px`;
      this.#canvas.style.height = `${SCREEN_HEIGHT * scale}px`;
    }

    #stop(): void {
      cancelAnimationFrame(this.#frame);
      clearInterval(this.#timer);
      this.#timer = undefined;
    }

    /** The cursor of the stream, when it is shown. */
    #cursor(): { row: number; col: number } | null {
      const cursor = this.#decoder?.cursor;
      return cursor?.visible ? cursor : null;
    }

    #paint(options: Pick<RenderPageOptions, 'blinkOn' | 'visible' | 'cursorOn'> = {}): void {
      const context = this.#canvas.getContext('2d');
      if (!context) return;
      const palette: PaletteName = this.getAttribute('palette') === 'monochrome' ? 'monochrome' : 'color';
      const cursor = options.visible ? null : this.#cursor();
      const { width, height, data } = renderPage(this.#page, { ...options, cursor, palette, scale: 1 });
      context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    }

    /** Draws the page: progressively when asked and `baud` is set, then with blinking. */
    #show(reveal: boolean): void {
      this.#stop();
      const reduced = reducedMotion();
      const blink = () => {
        this.#paint();
        if (this.getAttribute('blink') === 'false' || reduced || !(hasBlinking(this.#page) || this.#cursor())) return;
        // The cursor alternates with the blinking characters.
        let on = true;
        this.#timer = setInterval(() => {
          on = !on;
          this.#paint({ blinkOn: on, cursorOn: on });
        }, BLINK_MS);
      };
      const baud = Number(this.getAttribute('baud'));
      if (!reveal || !(baud > 0) || reduced) {
        blink();
        return;
      }
      // The same timing as Screen: each cell shows once the characters before it have arrived.
      const { delays } = revealSchedule(this.#page, baud);
      const start = performance.now();
      let shown = -1;
      const step = () => {
        const elapsed = performance.now() - start;
        let count = Math.max(shown, 0);
        while (count < delays.length && delays[count]! <= elapsed) count++;
        if (count !== shown) {
          shown = count;
          this.#paint({ visible: (index) => index < count });
        }
        if (count < delays.length) this.#frame = requestAnimationFrame(step);
        else {
          blink();
          this.dispatchEvent(new Event('revealend'));
        }
      };
      step();
    }
  };
}

/**
 * Registers `<videotex-screen>` (or another name). Attributes: `src` (a .vdt file to show), `baud` (draws
 * each new page at that speed, 1200 on a Minitel), `palette` ('color' or 'monochrome'), `scale` (CSS pixels
 * per dot; by default the largest whole number that fits) and `blink="false"`. Events: `load`, `error`
 * and `revealend`. Does nothing where custom elements do not exist, such as on a server.
 */
export function defineVideotexScreen(name = 'videotex-screen'): void {
  if (typeof customElements === 'undefined' || customElements.get(name)) return;
  customElements.define(name, createElementClass());
}
