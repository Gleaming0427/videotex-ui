// One Minitel connected to a service: pages go out, keys come in, typed characters are echoed in the
// input zones. The function keys follow the uses the STUM 1B recommends to services (part 1, ch. 4,
// table "Usage des touches de fonction", phase de saisie d'un formulaire).
import type { ReactNode } from 'react';
import { displayedColors, type Cell } from '../core/cell';
import { COLS } from '../core/grid';
import { VideotexInputDecoder, type VideotexInput } from '../core/input';
import type { FunctionKeyName } from '../core/keys';
import type { VtxColor } from '../core/palette';
import { createPage, type Page } from '../core/page';
import { decodeVideotex, encodeVideotex, encodeVideotexCells, VideotexDecoder } from '../core/videotex';
import { composeLayers, type VideotexField } from '../react/cells';
import { renderToPage, type RenderedPage } from './render';

const BEL = 0x07;
const CURSOR_ON = 0x11;
const CURSOR_OFF = 0x14;
const US = 0x1f;

/** What `receive` hands to the service. */
export type VideotexSessionEvent =
  /**
   * A function key the session did not handle itself. `starred`: typed after *, as in *Sommaire. `values`:
   * the input zones of the page, by name, and `field` the one with the cursor.
   */
  | {
      readonly type: 'key';
      readonly key: FunctionKeyName;
      readonly starred: boolean;
      readonly field: string | null;
      readonly values: Readonly<Record<string, string>>;
    }
  /** A character typed on a page without input zones. */
  | { readonly type: 'char'; readonly char: string }
  | Extract<VideotexInput, { type: 'identity' | 'cursor' | 'control' }>;

export interface VideotexSessionOptions {
  /** Sends bytes to the Minitel, such as `(bytes) => socket.send(bytes)`. */
  send(bytes: Uint8Array): void;
}

/** What `show` takes: a React tree with one `Screen`, a page, or a page with its input zones. */
export type VideotexContent = ReactNode | Page | RenderedPage;

interface Zone {
  readonly spec: VideotexField;
  value: string;
}

function isPage(content: unknown): content is Page {
  return typeof content === 'object' && content !== null && Array.isArray((content as Page).cells);
}

function toRendered(content: VideotexContent): RenderedPage {
  if (isRendered(content)) return content;
  if (isPage(content)) return { page: content, fields: [] };
  return renderToPage(content);
}

function isRendered(content: unknown): content is RenderedPage {
  return typeof content === 'object' && content !== null && isPage((content as RenderedPage).page) && 'fields' in content;
}

/** The colour of a cell that shows nothing but its background, of normal size; else null. */
function plainBackground(cell: Cell): VtxColor | null {
  if (cell.covered || cell.size !== 'normal') return null;
  const plain = cell.set === 'G0' ? cell.char === ' ' && !cell.underline : cell.mask === 0;
  return plain ? displayedColors(cell).bg : null;
}

/**
 * Whether two cells look the same. Cheaper than drawing the pages, and on the safe side: cells that differ
 * only where it does not show (a blank text cell and a blank mosaic of one background) count as the same;
 * anything else that differs counts as different.
 */
function sameLook(a: Cell, b: Cell): boolean {
  if (
    a.set === b.set && a.char === b.char && a.mask === b.mask && a.fg === b.fg && a.bg === b.bg && a.blink === b.blink &&
    a.inverse === b.inverse && a.underline === b.underline && a.size === b.size && a.covered === b.covered
  ) {
    return true;
  }
  const background = plainBackground(a);
  return background !== null && background === plainBackground(b);
}

/** Columns from the first to the last cell that looks different, row by row. */
function changes(before: Page, after: Page): { row: number; from: number; to: number }[] {
  const runs: { row: number; from: number; to: number }[] = [];
  after.cells.forEach((line, row) => {
    let from = -1;
    let to = -1;
    line.forEach((cell, col) => {
      if (sameLook(cell, before.cells[row]![col]!)) return;
      if (from < 0) from = col;
      to = col;
    });
    if (from >= 0) runs.push({ row, from, to });
  });
  return runs;
}

/** How many cells look different. */
function difference(a: Page, b: Page): number {
  let count = 0;
  a.cells.forEach((line, row) =>
    line.forEach((cell, col) => {
      if (!sameLook(cell, b.cells[row]![col]!)) count++;
    }),
  );
  return count;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * A Minitel connected to a service. `show` sends a page; `receive` takes what the Minitel sends and
 * returns what the service has to act on. While a page has input zones (`InputField`, `TextArea`), the
 * session echoes what is typed there, as Minitel services do, and handles the keys of a form:
 *
 * - Correction erases the last character, Annulation the zone, *Annulation every zone;
 * - Suite and Retour go to the next and previous zone (from the last to the first, and back);
 * - Répétition sends the page again with what was typed.
 *
 * Envoi, Sommaire, Guide, the starred keys, and Correction or Annulation on an empty zone come out as
 * `key` events with the values typed. Keys on a page without zones all come out, Répétition aside.
 *
 * `update` sends only the cells that change, for a message or live data.
 *
 * ```ts
 * const session = new VideotexSession({ send: (bytes) => socket.send(bytes) });
 * session.show(<Home />);
 * socket.on('message', (data) => {
 *   for (const event of session.receive(data)) if (event.type === 'key' && event.key === 'send') …
 * });
 * ```
 */
export class VideotexSession {
  readonly #send: (bytes: Uint8Array) => void;
  readonly #input = new VideotexInputDecoder();
  /** The page shown, before anything was typed. */
  #base: Page | null = null;
  #zones: Zone[] = [];
  #active = -1;
  /** Bytes sent since the last full page, to replay what the Minitel shows. */
  #history: Uint8Array[] = [];
  #screen = new VideotexDecoder();
  #out: Uint8Array[] = [];
  /** The last input was '*', added to the active zone or not: the next function key is starred. */
  #star: { added: boolean } | null = null;

  constructor(options: VideotexSessionOptions) {
    this.#send = options.send;
  }

  /**
   * Sends a page: a React tree with one `Screen` (drawn with `renderToPage`), a page, or a page with its
   * input zones. The cursor shows at the end of the first zone, or of the one named; without zones it is
   * hidden.
   */
  show(content: VideotexContent, options: { readonly field?: string } = {}): void {
    const rendered = toRendered(content);
    this.#base = rendered.page;
    this.#zones = rendered.fields.map((spec) => ({ spec, value: spec.value }));
    const named = options.field === undefined ? 0 : this.#zones.findIndex((zone) => zone.spec.name === options.field);
    if (named < 0) throw new Error(`No input zone is named "${options.field}".`);
    this.#active = this.#zones.length > 0 ? named : -1;
    this.#star = null;
    this.#full();
    this.#flush();
  }

  /**
   * Sends only what changed since the page shown: the new page is compared with what the Minitel shows,
   * and the cells that differ are written again in place (or their rows, when that comes closer). Zones
   * that keep their name keep what was typed, and the cursor stays in its zone. For a message on the
   * service row, or live data such as a clock: a few bytes instead of a page.
   */
  update(content: VideotexContent): void {
    if (!this.#base) {
      this.show(content);
      return;
    }
    const rendered = toRendered(content);
    const typed = new Map(this.#zones.map((zone) => [zone.spec.name, zone.value]));
    const active = this.field;
    this.#base = rendered.page;
    this.#zones = rendered.fields.map((spec) => {
      const zone: Zone = { spec, value: spec.value };
      const value = typed.get(spec.name);
      if (value !== undefined) zone.value = this.#fit(zone, value);
      return zone;
    });
    const kept = this.#zones.findIndex((zone) => zone.spec.name === active);
    this.#active = this.#zones.length === 0 ? -1 : Math.max(0, kept);
    const target = this.#composed();
    // What a whole page would show: cells a Minitel cannot show exactly are not sent again and again.
    this.#draw(target, decodeVideotex(encodeVideotex(target)));
    if (this.#active >= 0) this.#caret();
    else if (this.#screen.cursor.visible) this.#queue(Uint8Array.of(CURSOR_OFF));
    this.#flush();
  }

  /** The values of the input zones, by name. */
  get values(): Record<string, string> {
    return Object.fromEntries(this.#zones.map((zone) => [zone.spec.name, zone.value]));
  }

  /** The name of the zone with the cursor, or null. */
  get field(): string | null {
    return this.#zones[this.#active]?.spec.name ?? null;
  }

  /** What the Minitel shows now, as `decodeVideotex` would draw what the session sent. */
  get page(): Page {
    return this.#screen.page;
  }

  /** Puts the cursor at the end of a zone. */
  focus(name: string): void {
    const index = this.#zones.findIndex((zone) => zone.spec.name === name);
    if (index < 0) throw new Error(`No input zone is named "${name}".`);
    this.#active = index;
    this.#caret();
    this.#flush();
  }

  /** Changes what a zone holds, on the screen too: to clear it after Envoi, for example. */
  setValue(name: string, value: string): void {
    const zone = this.#zones.find((z) => z.spec.name === name);
    if (!zone) throw new Error(`No input zone is named "${name}".`);
    zone.value = this.#fit(zone, value);
    this.#redraw(zone);
    this.#caret();
    this.#flush();
  }

  /** Rings the Minitel (code BEL): a sound of less than a second, as for a wrong key. */
  bell(): void {
    this.#queue(Uint8Array.of(BEL));
    this.#flush();
  }

  /** Sends bytes as they are, such as a message on row 0. The session keeps track of what they show. */
  write(data: Uint8Array | string): void {
    this.#queue(typeof data === 'string' ? Uint8Array.from(data, (c) => c.charCodeAt(0) & 0xff) : data);
    this.#flush();
  }

  /** Takes what the Minitel sent (a WebSocket message, for example) and returns what the service has to act on. */
  receive(data: Uint8Array | ArrayBuffer | string): VideotexSessionEvent[] {
    const events: VideotexSessionEvent[] = [];
    for (const input of this.#input.write(data)) this.#handle(input, events);
    this.#flush();
    return events;
  }

  #handle(input: VideotexInput, events: VideotexSessionEvent[]): void {
    const star = this.#star;
    this.#star = null;
    const zone = this.#zones[this.#active];
    if (input.type === 'char') {
      if (!zone) {
        events.push(input);
        this.#star = input.char === '*' ? { added: false } : null;
        return;
      }
      const allowed = !zone.spec.digits || /^[0-9]$/.test(input.char);
      const added = allowed && [...zone.value].length < this.#limit(zone);
      if (added) {
        zone.value += input.char;
        this.#redraw(zone);
        this.#caret();
      }
      if (input.char === '*') this.#star = { added };
      return;
    }
    if (input.type !== 'key') {
      events.push(input);
      return;
    }
    // A * typed just before a function key is part of the key, not of the zone.
    if (star?.added && zone && zone.value.endsWith('*')) {
      zone.value = zone.value.slice(0, -1);
      this.#redraw(zone);
      this.#caret();
    }
    if (!this.#formKey(input.key, !!star, zone)) {
      events.push({ type: 'key', key: input.key, starred: !!star, field: this.field, values: this.values });
    }
  }

  /** Handles a key as a form does; false when it is the service's. */
  #formKey(key: FunctionKeyName, starred: boolean, zone: Zone | undefined): boolean {
    const count = this.#zones.length;
    switch (key) {
      case 'correction':
        if (starred || !zone || zone.value === '') return false;
        zone.value = [...zone.value].slice(0, -1).join('');
        this.#redraw(zone);
        this.#caret();
        return true;
      case 'cancel':
        if (starred && count > 0) {
          for (const z of this.#zones) {
            z.value = '';
            this.#redraw(z);
          }
          this.#active = 0;
          this.#caret();
          return true;
        }
        if (starred || !zone || zone.value === '') return false;
        zone.value = '';
        this.#redraw(zone);
        this.#caret();
        return true;
      case 'next':
      case 'back':
        if (starred || count < 2) return false;
        this.#active = (this.#active + (key === 'next' ? 1 : count - 1)) % count;
        this.#caret();
        return true;
      case 'repeat':
        if (starred || !this.#base) return false;
        this.#full();
        return true;
      default:
        return false;
    }
  }

  #limit(zone: Zone): number {
    return Math.max(0, zone.spec.width * zone.spec.rows);
  }

  #fit(zone: Zone, value: string): string {
    const chars = [...value.replace(/\r\n?|\n/g, ' ')];
    return (zone.spec.digits ? chars.filter((c) => /^[0-9]$/.test(c)) : chars).slice(0, this.#limit(zone)).join('');
  }

  /** The page with every zone showing its value. */
  #composed(): Page {
    return composeLayers(this.#base ?? createPage(), this.#zones.map((zone) => zone.spec.draw(zone.value)));
  }

  /** The page with every zone showing its value: the whole screen, sent again from a blank one. */
  #full(): void {
    if (!this.#base) return;
    const page = this.#composed();
    this.#history = [];
    this.#screen = new VideotexDecoder();
    this.#queue(encodeVideotex(page));
    if (this.#active >= 0) this.#caret();
    else this.#queue(Uint8Array.of(CURSOR_OFF));
  }

  /** Draws a zone with its value, over what the Minitel shows. */
  #redraw(zone: Zone): void {
    const target = composeLayers(this.#screen.page, [zone.spec.draw(zone.value)]);
    this.#draw(target, target);
  }

  /**
   * Brings the screen to `goal`, writing the cells of `source`: only the cells that look different, in place,
   * when that reaches the goal; else their whole rows, if that comes closer (a background or underline can
   * need a delimiter before the cells, and a zone must end where it should).
   */
  #draw(source: Page, goal: Page): void {
    const runs = changes(this.#screen.page, goal);
    if (runs.length === 0) return;
    const cells = concat(runs.map(({ row, from, to }) => encodeVideotexCells(source, row, from, to)));
    const cellsOff = difference(this.#replay(cells), goal);
    if (cellsOff === 0) {
      this.#queue(cells);
      return;
    }
    const rows = concat(runs.map(({ row }) => encodeVideotexCells(source, row, 0, COLS - 1)));
    this.#queue(difference(this.#replay(rows), goal) < cellsOff ? rows : cells);
  }

  /** Puts the cursor after the value of the active zone, and shows it. */
  #caret(): void {
    const zone = this.#zones[this.#active];
    if (!zone) return;
    const { top, left, width, rows } = zone.spec;
    const length = [...zone.value].length;
    const index = Math.max(0, Math.min(length, width * rows - 1));
    const row = top + Math.floor(index / Math.max(1, width));
    const col = Math.min(COLS - 1, left + (index % Math.max(1, width)));
    const cursor = this.#screen.cursor;
    const bytes: number[] = [];
    if (cursor.row !== row || cursor.col !== col) bytes.push(US, 0x40 + row, 0x41 + col);
    if (!cursor.visible) bytes.push(CURSOR_ON);
    if (bytes.length > 0) this.#queue(Uint8Array.from(bytes));
  }

  /** What the Minitel would show after these bytes. */
  #replay(bytes: Uint8Array): Page {
    // One write: each one draws the page.
    return new VideotexDecoder().write(concat([...this.#history, bytes]));
  }

  #queue(bytes: Uint8Array): void {
    if (bytes.length === 0) return;
    this.#history.push(bytes);
    this.#screen.write(bytes);
    this.#out.push(bytes);
  }

  #flush(): void {
    if (this.#out.length === 0) return;
    const bytes = concat(this.#out);
    this.#out = [];
    this.#send(bytes);
  }
}
