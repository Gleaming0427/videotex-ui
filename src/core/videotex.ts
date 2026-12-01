// Videotex streams: the bytes a Minitel 1B receives in Videotex mode, as stored in .vdt files (made with
// miedit, for example).
//
// decodeVideotex(stream) draws a stream like a Minitel 1B, zone attributes and delimiters included.
// encodeVideotex(page) writes a page as a stream; videotexMismatches(page) lists the cells a Minitel
// cannot show exactly. Codes and rules: STUM 1B, part 2, ch. 2, §1.2 (see docs/SPECS.md).
import { BLANK_CELL, isVisiblyEmpty, sizeFromSpan, sizeSpan, type Cell, type CharSize } from './cell';
import { CELL_HEIGHT, CELL_WIDTH, COLS, LAST_ROW, ROWS, SCREEN_WIDTH } from './grid';
import { g1CodeToMask, maskToG1Code, SIXEL_FULL } from './mosaic';
import type { Page } from './page';
import type { VtxColor } from './palette';
import { renderPageDots } from './render';
import { ACCENTED, G0_SPECIAL, G2_ACCENTS, G2_SYMBOLS, UNKNOWN } from './charsets';

// Codes of the C0 set (STUM 1B, C0 and C1 table, document page 92).
const NUL = 0x00;
const SOH = 0x01;
const EOT = 0x04;
const BEL = 0x07;
const BS = 0x08;
const HT = 0x09;
const LF = 0x0a;
const VT = 0x0b;
const FF = 0x0c;
const CR = 0x0d;
const SO = 0x0e;
const SI = 0x0f;
const CURSOR_ON = 0x11;
const REP = 0x12;
const SEP = 0x13;
const CURSOR_OFF = 0x14;
const CAN = 0x18;
const SS2 = 0x19;
const SUB = 0x1a;
const ESC = 0x1b;
const SS3 = 0x1d;
const RS = 0x1e;
const US = 0x1f;
const SP = 0x20;
const DEL = 0x7f;

const SIZES: readonly CharSize[] = ['normal', 'double-height', 'double-width', 'double-size'];

/** Attributes defined by zone: background (and underline) of text, masking. */
interface Zone {
  readonly bg: VtxColor;
  readonly underline: boolean;
  readonly masked: boolean;
}

const NO_ZONE: Zone = Object.freeze({ bg: 0, underline: false, masked: false });

/** PRO1 code of the identification request. */
const ENQROM = 0x7b;

/**
 * Identification of a Minitel 1B with the VGP5 character set: maker, type, software version. "Cu<" is one of
 * the versions the STUM lists (part 1, ch. 1, §4: Cu5, Cu; and Cu< for TELIC and MATRA, Bu0 and later for RTIC).
 */
export const DEFAULT_IDENTITY = 'Cu<';

/** Where the cursor is: row and column (from 0), and whether it is shown. */
export interface VideotexCursor {
  readonly row: number;
  readonly col: number;
  readonly visible: boolean;
}

/** Thrown when a stream ends inside a sequence: its start is kept for the next part. */
const INCOMPLETE = Symbol('incomplete sequence');

/** One position of the page memory. Zone attributes are worked out when the page is shown. */
interface Slot {
  readonly g1: boolean;
  readonly char: string;
  readonly mask: number;
  readonly fg: VtxColor;
  /** Background of a mosaic, which also starts a zone of that background. */
  readonly bg: VtxColor;
  readonly blink: boolean;
  readonly inverse: boolean;
  readonly size: CharSize;
  readonly disjoint: boolean;
  readonly covered: boolean;
  /** On a delimiter (a space received after zone attributes): the zone it starts. */
  readonly zone: Zone | null;
}

const EMPTY: Slot = Object.freeze({
  g1: false,
  char: ' ',
  mask: 0,
  fg: 7,
  bg: 0,
  blink: false,
  inverse: false,
  size: 'normal',
  disjoint: false,
  covered: false,
  zone: null,
});
/** What FF and the erase functions write: black mosaics, which delimit the background (STUM 1B, §1.2.5.3). */
const BLACK: Slot = Object.freeze({ ...EMPTY, g1: true });

/** The zone after a slot, given the zone before it. */
function nextZone(zone: Zone, slot: Slot): Zone {
  // A delimiter is written again on every position a double size covers (STUM 1B, §1.2.4.3, note 2).
  if (slot.zone) return slot.zone;
  if (slot.covered) return zone;
  // A mosaic delimits the background; underlining does not carry over a mosaic (STUM 1B, §1.1.3).
  if (slot.g1) return { bg: slot.bg, underline: false, masked: zone.masked };
  return zone;
}

type LatentZone = { -readonly [K in keyof Zone]?: Zone[K] };

interface CharacterState {
  g1: boolean;
  fg: VtxColor;
  blink: boolean;
  inverse: boolean;
  size: CharSize;
  disjoint: boolean;
}

const INITIAL_STATE: Readonly<CharacterState> = { g1: false, fg: 7, blink: false, inverse: false, size: 'normal', disjoint: false };

/** A Minitel 1B screen in Videotex mode, page mode. */
class Terminal {
  readonly #memory: Slot[][] = Array.from({ length: ROWS }, () => Array<Slot>(COLS).fill(EMPTY));
  #row = 1;
  #col = 0;
  #state: CharacterState = { ...INITIAL_STATE };
  /** Zone attributes received since the last delimiter. */
  #latent: LatentZone | null = null;
  /**
   * Zone attributes in force for the next delimiter: the terminal does not read the page memory back, so
   * a delimiter takes these, changed by the latent ones, wherever the cursor has moved (STUM 1B, §1.2.4.3).
   */
  #serial: Zone = NO_ZONE;
  #last: { readonly g1: boolean; readonly char: string; readonly mask: number } | null = null;
  #revealed = false;
  /** The cursor is not shown when the Minitel starts (STUM 1B, §1.2.2). */
  #cursorOn = false;
  /** BEL codes received. */
  bells = 0;
  /** Answers to send to the service: cursor position, identification. */
  readonly replies: number[] = [];
  readonly #identity: readonly number[];

  constructor(identity = DEFAULT_IDENTITY) {
    this.#identity = [...identity].map((char) => char.charCodeAt(0) & 0x7f);
  }

  /** Where the next character goes, and whether the cursor is shown there. */
  get cursor(): VideotexCursor {
    return { row: this.#row, col: Math.min(this.#col, COLS - 1), visible: this.#cursorOn };
  }
  #insert = false;
  /** Position and attributes before going to row 0, given back by LF. */
  #saved: { row: number; col: number; state: CharacterState; latent: LatentZone | null; serial: Zone } | null = null;

  /**
   * Draws the bytes and returns how many were used. With `streaming`, a sequence cut by the end of the
   * bytes is left for later: the count stops before it. Without, it is dropped.
   */
  run(bytes: Uint8Array, streaming = false): number {
    let i = 0;
    let inSequence = false;
    // NUL is ignored everywhere, even inside sequences (STUM 1B, §1.2.6.1).
    const next = (): number | undefined => {
      while (i < bytes.length && (bytes[i]! & 0x7f) === NUL) i++;
      if (i < bytes.length) return bytes[i++]! & 0x7f;
      if (streaming && inSequence) throw INCOMPLETE;
      return undefined;
    };
    // Inside a sequence, a C0 code ends it and is then handled (resynchronisation, STUM 1B, §1.2.8).
    const param = (): number | undefined => {
      const b = next();
      if (b === undefined || b >= SP) return b;
      i--;
      return undefined;
    };

    // Every handler reads all the bytes of its sequence before it changes anything, so a sequence cut short
    // changes nothing and can be read again from its start.
    for (;;) {
      const start = i;
      inSequence = false;
      const b = next();
      if (b === undefined) return bytes.length;
      inSequence = true;
      try {
        this.#code(b, next, param);
      } catch (error) {
        if (error === INCOMPLETE) return start;
        throw error;
      }
    }
  }

  #code(b: number, next: () => number | undefined, param: () => number | undefined): void {
    if (b >= SP) {
      this.#graphic(b);
      return;
    }
    switch (b) {
      case BS:
        this.#back();
        break;
      case HT:
        this.#forward();
        break;
      case LF:
        this.#down();
        break;
      case VT:
        if (this.#row > 1) this.#row -= 1;
        else if (this.#row === 1) this.#row = LAST_ROW;
        break;
      case CR:
        this.#col = 0;
        break;
      case FF:
        for (let row = 1; row < ROWS; row++) this.#memory[row]!.fill(BLACK);
        this.#home();
        break;
      case RS:
        this.#home();
        break;
      case US: {
        const row = param();
        const col = row === undefined ? undefined : param();
        if (row === undefined || col === undefined) break;
        if (row >= 0x40 && col >= 0x41 && row - 0x40 < ROWS && col - 0x40 <= COLS) this.#moveTo(row - 0x40, col - 0x41);
        break;
      }
      case CAN:
        for (let col = this.#col; col < COLS; col++) this.#memory[this.#row]![col] = this.#blank();
        break;
      case SO:
        // Size and inverse do not apply to mosaics and stay cancelled; underlining stops (STUM 1B, §1.2.4.2-3).
        this.#state = { ...this.#state, g1: true, size: 'normal', inverse: false };
        this.#serial = { ...this.#serial, underline: false };
        if (this.#latent) {
          delete this.#latent.underline;
          if (Object.keys(this.#latent).length === 0) this.#latent = null;
        }
        break;
      case SI:
        this.#state = { ...this.#state, g1: false, disjoint: false };
        break;
      case SS2: {
        if (this.#state.g1) break;
        const code = param();
        if (code === undefined) break;
        const accent = G2_ACCENTS.get(code);
        if (accent === undefined) {
          this.#putText(G2_SYMBOLS.get(code) ?? UNKNOWN);
          break;
        }
        const letter = param();
        if (letter === undefined) break;
        const base = this.#g0Char(letter);
        const accented = (base + accent).normalize('NFC');
        // An accent on a letter the Minitel has no accented form for shows the letter alone.
        this.#putText(ACCENTED.includes(accented) ? accented : base);
        break;
      }
      case REP: {
        const count = param();
        if (count === undefined || count < 0x40 || !this.#last) break;
        const last = this.#last;
        for (let n = 0; n < count - 0x40; n++) {
          if (last.g1) this.#putMosaic(last.mask);
          else this.#putText(last.char);
        }
        break;
      }
      case ESC:
        this.#escape(param, next);
        break;
      case SEP:
      case SS3:
        param();
        break;
      case SUB:
        // Error symbol: a full block with the current attributes (STUM 1B, §1.2.8).
        this.#putMosaic(SIXEL_FULL);
        break;
      case CURSOR_ON:
      case CURSOR_OFF:
        // Cursor shown or not (STUM 1B, §1.2.6.4).
        this.#cursorOn = b === CURSOR_ON;
        break;
      case BEL:
        // A sound of less than a second (STUM 1B, §1.2.6.1): counted, for the page to play.
        this.bells += 1;
        break;
      default:
        // The codes without an action on the screen.
        break;
    }
  }

  page(): Page {
    const cells = this.#memory.map((slots) => {
      let zone = NO_ZONE;
      return Object.freeze(
        slots.map((slot) => {
          const cell = this.#cell(slot, zone);
          zone = nextZone(zone, slot);
          return cell;
        }),
      );
    });
    return Object.freeze({ cells: Object.freeze(cells) });
  }

  #cell(slot: Slot, zone: Zone): Cell {
    if (slot.covered) {
      const bg = slot.g1 ? slot.bg : (slot.zone ?? zone).bg;
      return Object.freeze({ ...BLANK_CELL, fg: slot.fg, bg, inverse: slot.inverse, covered: true });
    }
    if (slot.g1) {
      const hidden = zone.masked && !this.#revealed;
      return Object.freeze({
        ...BLANK_CELL,
        set: 'G1',
        mask: hidden ? 0 : slot.mask,
        fg: slot.fg,
        bg: slot.bg,
        blink: slot.blink,
        underline: slot.disjoint,
      });
    }
    // A delimiter is a space without underline or blinking, in the zone it starts (STUM 1B, §1.1.1).
    const own = slot.zone ?? zone;
    const hidden = !slot.zone && own.masked && !this.#revealed;
    return Object.freeze({
      ...BLANK_CELL,
      char: hidden ? ' ' : slot.char,
      fg: slot.fg,
      bg: own.bg,
      blink: slot.blink && !slot.zone && !hidden,
      inverse: slot.inverse && !hidden,
      underline: own.underline && !slot.zone && !hidden,
      size: slot.size,
    });
  }

  #g0Char(code: number): string {
    return G0_SPECIAL.get(code) ?? String.fromCharCode(code);
  }

  #graphic(code: number): void {
    if (code === DEL) {
      // Obliteration: a block in the character color; in G1 the same as 0x5F (STUM 1B, §1.2.6.1).
      this.#putMosaic(SIXEL_FULL);
    } else if (this.#state.g1) {
      // Columns 4 and 5 of G1 are blank, except the full block at 0x5F (STUM 1B, schéma 2.6).
      this.#putMosaic(code >= 0x40 && code < 0x5f ? 0 : g1CodeToMask(code));
    } else {
      this.#putText(this.#g0Char(code));
    }
  }

  /** A space of the current set and attributes, for CAN. Not a delimiter. */
  #blank(): Slot {
    const { g1, fg, blink, inverse } = this.#state;
    if (g1) return { ...BLACK, fg, blink, bg: this.#latent?.bg ?? this.#serial.bg };
    return { ...EMPTY, fg, inverse };
  }

  #putText(char: string): void {
    const { fg, blink, inverse } = this.#state;
    const row = this.#row;
    const col = this.#col;
    // A space received after zone attributes is a delimiter: it starts a zone with them (STUM 1B, §1.2.4.3).
    const delimiter = char === ' ' && this.#latent !== null;
    const zone = delimiter ? { ...this.#serial, ...this.#latent } : null;
    if (zone) {
      this.#serial = zone;
      this.#latent = null;
    }
    // Rows 0 and 1 have no double heights; column 40 has no double width (STUM 1B, §1.2.4.2, §1.2.5.3).
    const span = sizeSpan(this.#state.size);
    const height = span.height === 2 && row <= 1 ? 1 : span.height;
    const width = col === COLS - 1 || height !== span.height ? 1 : span.width;
    const slot: Slot = { ...EMPTY, char, fg, blink, inverse, size: sizeFromSpan(width, height), zone };
    if (this.#insert) this.#shiftRight(row, col, width);
    this.#memory[row]![col] = slot;
    const covered: Slot = { ...slot, covered: true };
    if (width === 2) this.#memory[row]![col + 1] = covered;
    if (height === 2) this.#memory[row - 1]![col] = covered;
    if (width === 2 && height === 2) this.#memory[row - 1]![col + 1] = covered;
    this.#last = { g1: false, char, mask: 0 };
    this.#advance(width, height);
  }

  #putMosaic(mask: number): void {
    const { fg, blink, disjoint } = this.#state;
    // A mosaic takes the background received since the last delimiter, and validates it (STUM 1B, §1.2.4.3).
    const bg = this.#latent?.bg ?? this.#serial.bg;
    this.#serial = { ...this.#serial, bg };
    if (this.#latent?.bg !== undefined) {
      delete this.#latent.bg;
      if (Object.keys(this.#latent).length === 0) this.#latent = null;
    }
    if (this.#insert) this.#shiftRight(this.#row, this.#col, 1);
    this.#memory[this.#row]![this.#col] = { ...EMPTY, g1: true, mask, fg, bg, blink, disjoint };
    this.#last = { g1: true, char: ' ', mask };
    this.#advance(1, 1);
  }

  /** After a character: the next position, wrapping to the next row (STUM 1B, §1.2.5.3). */
  #advance(width: number, height: number): void {
    this.#col += width;
    if (this.#col < COLS) return;
    if (this.#row === 0) {
      // Row 0 never overflows: the rest is written in column 40.
      this.#col = COLS - 1;
      return;
    }
    // A double height skips one more row; past row 24, page mode goes back to row 1 (row 2 for double heights).
    this.#col = 0;
    this.#row += height;
    if (this.#row > LAST_ROW) this.#row = height;
  }

  #shiftRight(row: number, col: number, count: number): void {
    const slots = this.#memory[row]!;
    slots.splice(col, 0, ...Array<Slot>(count).fill(BLACK));
    slots.length = COLS;
  }

  #back(): void {
    if (this.#col > 0) this.#col -= 1;
    else if (this.#row === 0) return;
    else {
      this.#row = this.#row === 1 ? LAST_ROW : this.#row - 1;
      this.#col = COLS - 1;
    }
  }

  #forward(): void {
    if (this.#col < COLS - 1) this.#col += 1;
    else if (this.#row === 0) return;
    else {
      this.#row = this.#row === LAST_ROW ? 1 : this.#row + 1;
      this.#col = 0;
    }
  }

  #down(): void {
    if (this.#row === 0) {
      // Back to where the cursor was before row 0, with the attributes of that time (STUM 1B, §1.2.5.3).
      const saved = this.#saved;
      this.#saved = null;
      if (!saved) return;
      this.#row = saved.row;
      this.#col = saved.col;
      this.#state = saved.state;
      this.#latent = saved.latent;
      this.#serial = saved.serial;
      return;
    }
    this.#row = this.#row === LAST_ROW ? 1 : this.#row + 1;
  }

  /** US, RS and FF separate articles: back to G0, white on black, normal size (STUM 1B, §1.2.5.3). */
  #separate(): void {
    this.#state = { ...INITIAL_STATE };
    this.#latent = null;
    // US resets the zone attributes too; they show from the next delimiter (STUM 1B, §1.2.5.3).
    this.#serial = NO_ZONE;
  }

  #home(): void {
    this.#saved = null;
    this.#row = 1;
    this.#col = 0;
    this.#separate();
  }

  #moveTo(row: number, col: number): void {
    if (row === 0 && this.#row !== 0) {
      this.#saved = {
        row: this.#row,
        col: this.#col,
        state: { ...this.#state },
        latent: this.#latent && { ...this.#latent },
        serial: this.#serial,
      };
    } else if (row !== 0) {
      this.#saved = null;
    }
    this.#row = row;
    this.#col = col;
    this.#separate();
  }

  #escape(param: () => number | undefined, next: () => number | undefined): void {
    const code = param();
    if (code === undefined) return;
    const g1 = this.#state.g1;
    const latent = (): LatentZone => (this.#latent ??= {});
    if (code >= 0x40 && code <= 0x47) this.#state.fg = (code - 0x40) as VtxColor;
    else if (code >= 0x50 && code <= 0x57) latent().bg = (code - 0x50) as VtxColor;
    else if (code === 0x48 || code === 0x49) this.#state.blink = code === 0x48;
    else if (code >= 0x4c && code <= 0x4f) {
      // No sizes in G1; double height and double size are ignored on rows 0 and 1 (STUM 1B, §1.2.4.2).
      const size = SIZES[code - 0x4c]!;
      if (!g1 && !(this.#row <= 1 && sizeSpan(size).height === 2)) this.#state.size = size;
    } else if (code === 0x58 || code === 0x5f) latent().masked = code === 0x58;
    else if (code === 0x59 || code === 0x5a) {
      // Lining: underline for text (a zone attribute), disjoint for mosaics (a character attribute).
      if (g1) this.#state.disjoint = code === 0x5a;
      else latent().underline = code === 0x5a;
    } else if (code === 0x5c || code === 0x5d) {
      if (!g1) this.#state.inverse = code === 0x5d;
    } else if (code === 0x5b) this.#csi(param);
    else if (code === 0x25) {
      // Transparency: everything is ignored up to ESC 0x25 0x40 or ESC 0x2F 0x3F (STUM 1B, §1.2.7).
      for (let b = next(), prev: number[] = []; b !== undefined; b = next()) {
        prev = [...prev.slice(-1), b];
        if (prev[0] === ESC && (b === 0x25 || b === 0x2f)) {
          const end = next();
          if ((b === 0x25 && end === 0x40) || (b === 0x2f && end === 0x3f)) return;
        }
      }
    } else if (code === 0x39) {
      // PRO1. ENQROM asks for the identification: SOH, maker, type, software version, EOT (STUM 1B, part 2, ch. 6, §6.1).
      if (param() === ENQROM) this.replies.push(SOH, ...this.#identity, EOT);
    } else if (code === 0x61) {
      // Cursor position request: US, row, column (STUM 1B, §1.2.6.2 and part 2, ch. 6, §6.2).
      this.replies.push(US, 0x40 + this.#row, 0x41 + Math.min(this.#col, COLS - 1));
    }
    else if (code === 0x3a) {
      param();
      param();
    } else if (code === 0x3b) {
      param();
      param();
      param();
    } else if (code === 0x35 || code === 0x36 || code === 0x37) param();
    else if (code === 0x23) {
      // ESC 0x23 0x20 0x58 masks the whole screen, ESC 0x23 0x20 0x5F reveals it (STUM 1B, §1.2.4.4).
      if (param() !== SP) return;
      const final = param();
      if (final === 0x58 || final === 0x5f) this.#revealed = final === 0x5f;
    } else if (code >= 0x20 && code <= 0x2f) {
      // Other ISO 2022 sequences are filtered: intermediates, then a final byte.
      for (let b = param(); b !== undefined && b <= 0x2f; b = param());
    }
  }

  /** CSI sequences (ISO 6429): cursor moves and erasing; none on row 0 (STUM 1B, §1.2.5.2). */
  #csi(param: () => number | undefined): void {
    let params = '';
    let final: number | undefined;
    for (let b = param(); b !== undefined; b = param()) {
      if (b >= 0x30 && b <= 0x3f) params += String.fromCharCode(b);
      else if (b >= 0x40) {
        final = b;
        break;
      }
    }
    if (final === undefined || this.#row === 0) return;
    const values = params.split(';').map((p) => (p === '' ? undefined : Number(p)));
    const n = Math.max(1, values[0] ?? 1);
    const row = this.#row;
    const col = this.#col;
    const rows = this.#memory;
    const erase = (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
      for (let r = fromRow; r <= toRow; r++) {
        for (let c = r === fromRow ? fromCol : 0; c <= (r === toRow ? toCol : COLS - 1); c++) rows[r]![c] = BLACK;
      }
    };
    switch (final) {
      case 0x41: // A: up
        this.#row = Math.max(1, row - n);
        break;
      case 0x42: // B: down
        this.#row = Math.min(LAST_ROW, row + n);
        break;
      case 0x43: // C: right
        this.#col = Math.min(COLS - 1, col + n);
        break;
      case 0x44: // D: left
        this.#col = Math.max(0, col - n);
        break;
      case 0x48: {
        // H: row;column
        const r = values[0] ?? 1;
        const c = values[1] ?? 1;
        if (r >= 1 && r <= LAST_ROW && c >= 1 && c <= COLS) {
          this.#row = r;
          this.#col = c - 1;
        }
        break;
      }
      case 0x4a: {
        // J: erase in the screen (rows 1 to 24)
        const mode = values[0] ?? 0;
        if (mode === 0) erase(row, col, LAST_ROW, COLS - 1);
        else if (mode === 1) erase(1, 0, row, col);
        else if (mode === 2) erase(1, 0, LAST_ROW, COLS - 1);
        break;
      }
      case 0x4b: {
        // K: erase in the row
        const mode = values[0] ?? 0;
        if (mode === 0) erase(row, col, row, COLS - 1);
        else if (mode === 1) erase(row, 0, row, col);
        else if (mode === 2) erase(row, 0, row, COLS - 1);
        break;
      }
      case 0x50: {
        // P: delete characters
        const slots = rows[row]!;
        slots.splice(col, Math.min(n, COLS - col));
        while (slots.length < COLS) slots.push(BLACK);
        break;
      }
      case 0x40: // @: insert characters
        this.#shiftRight(row, col, Math.min(n, COLS - col));
        break;
      case 0x4d: // M: delete rows
      case 0x4c: {
        // L: insert rows
        const page = rows.slice(1);
        const at = row - 1;
        const count = Math.min(n, ROWS - 1 - at);
        if (final === 0x4d) page.splice(at, count);
        else page.splice(at, 0, ...Array.from({ length: count }, () => Array<Slot>(COLS).fill(BLACK)));
        const blank = () => Array<Slot>(COLS).fill(BLACK);
        const result = final === 0x4d ? [...page, ...Array.from({ length: count }, blank)] : page.slice(0, ROWS - 1);
        result.forEach((slots, i) => (rows[i + 1] = slots));
        break;
      }
      case 0x68: // h: set mode (4: insert)
      case 0x6c: // l: reset mode
        if (params === '4') this.#insert = final === 0x68;
        break;
      default:
        break;
    }
  }
}

function bytesOf(data: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (typeof data === 'string') return Uint8Array.from(data, (c) => c.charCodeAt(0) & 0xff);
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

/**
 * Draws a Videotex stream (the contents of a .vdt file) like a Minitel 1B in Videotex mode, page mode,
 * from a blank screen. Zone attributes follow the Minitel: a background or underline change applies
 * from the next delimiter, a space or a mosaic. A string is read as one byte per character.
 */
export function decodeVideotex(data: Uint8Array | ArrayBuffer | string): Page {
  const terminal = new Terminal();
  terminal.run(bytesOf(data));
  return terminal.page();
}

/** Longest unfinished sequence kept between two parts of a stream; past it, the bytes are read as they are. */
const MAX_PENDING = 4096;

/**
 * Draws a stream that arrives in parts, such as the messages of a WebSocket: the screen stays between two
 * parts, and a sequence cut between them waits for the rest. One `write` of a whole stream gives the same
 * page as `decodeVideotex`.
 */
export interface VideotexDecoderOptions {
  /**
   * The three bytes sent back when the service asks for the identification of the terminal (maker, type,
   * software version). Default: `DEFAULT_IDENTITY`, a Minitel 1B.
   */
  readonly identity?: string;
}

export class VideotexDecoder {
  readonly #terminal: Terminal;
  #pending = new Uint8Array(0);
  #page: Page | null = null;

  constructor(options: VideotexDecoderOptions = {}) {
    const identity = options.identity ?? DEFAULT_IDENTITY;
    if (!/^[\x20-\x7e]{3}$/.test(identity)) throw new RangeError(`identity must be 3 printable ASCII characters, got "${identity}".`);
    this.#terminal = new Terminal(identity);
  }

  /** Adds bytes to the stream (a string is read as one byte per character) and returns the page. */
  write(data: Uint8Array | ArrayBuffer | string): Page {
    const part = bytesOf(data);
    let bytes = part;
    if (this.#pending.length > 0) {
      bytes = new Uint8Array(this.#pending.length + part.length);
      bytes.set(this.#pending);
      bytes.set(part, this.#pending.length);
    }
    this.#pending = bytes.slice(this.#terminal.run(bytes, true));
    if (this.#pending.length > MAX_PENDING) {
      this.#terminal.run(this.#pending);
      this.#pending = new Uint8Array(0);
    }
    this.#page = null;
    return this.page;
  }

  /** The page as it shows now. */
  get page(): Page {
    return (this.#page ??= this.#terminal.page());
  }

  /** Where the next character goes, and whether the cursor is shown (codes 0x11 and 0x14). */
  get cursor(): VideotexCursor {
    return this.#terminal.cursor;
  }

  /** How many BEL codes (a sound on a Minitel) have been received. */
  get bells(): number {
    return this.#terminal.bells;
  }

  /**
   * The answers the terminal owes the service since the last call: its cursor position (asked with ESC 0x61)
   * and its identification (asked with PRO1 ENQROM). Send them back to the service.
   */
  takeReplies(): Uint8Array {
    return Uint8Array.from(this.#terminal.replies.splice(0));
  }
}

// Encoding

const LINE_CODES: ReadonlyMap<string, number> = new Map([...[...G0_SPECIAL].map(([code, char]) => [char, code] as const), ['|', 0x7c]]);
/** ASCII characters whose code the Minitel draws as something else. */
const NOT_IN_G0 = '^`{|}~';
const SYMBOL_CODES: ReadonlyMap<string, number> = new Map(
  [...G2_SYMBOLS].filter(([, char]) => char !== '$' && char !== '#' && char !== '↑').map(([code, char]) => [char, code] as const),
);
const ACCENT_CODES: ReadonlyMap<string, number> = new Map([...G2_ACCENTS].map(([code, mark]) => [mark, code] as const));

/** Bytes of a G0 character; characters a Minitel cannot show become a low bar. */
function textBytes(char: string): number[] {
  const line = LINE_CODES.get(char);
  if (line !== undefined) return [line];
  const code = char.length === 1 ? char.charCodeAt(0) : -1;
  if (code >= SP && code < DEL && !NOT_IN_G0.includes(char)) return [code];
  const symbol = SYMBOL_CODES.get(char);
  if (symbol !== undefined) return [SS2, symbol];
  if (ACCENTED.includes(char)) {
    const [letter, mark] = [...char.normalize('NFD')];
    return [SS2, ACCENT_CODES.get(mark!)!, letter!.charCodeAt(0)];
  }
  return [UNKNOWN.charCodeAt(0)];
}

/** In G2 for the screen, but not on the keyboard (STUM 1B, part 2, ch. 3, §5.1). */
const NOT_ON_KEYBOARD = '¼½¾';

/**
 * Bytes a Minitel 1B keyboard sends for this text in Videotex mode: G0 codes, SS2 sequences for £ § ° ± ←
 * → ↓ ÷ Œ œ ß, and for an accented letter the accent (SS2 then its code) then the letter; a line break is
 * CR (STUM 1B, part 2, ch. 3, §5.1). Characters the keyboard cannot send are left out.
 */
export function keyboardBytes(text: string): Uint8Array {
  const out: number[] = [];
  for (const char of text.replace(/\r\n?/g, '\n').normalize('NFC')) {
    if (char === '\n') out.push(CR);
    else if (!NOT_ON_KEYBOARD.includes(char)) {
      const bytes = textBytes(char);
      // textBytes writes a low bar for what it cannot encode.
      if (char === UNKNOWN || bytes.length !== 1 || bytes[0] !== UNKNOWN.charCodeAt(0)) out.push(...bytes);
    }
  }
  return Uint8Array.from(out);
}

function sameCell(a: Cell, b: Cell): boolean {
  return (
    a.set === b.set && a.char === b.char && a.mask === b.mask && a.fg === b.fg && a.bg === b.bg && a.blink === b.blink &&
    a.inverse === b.inverse && a.underline === b.underline && a.size === b.size && a.covered === b.covered
  );
}

/** Writes a page as a stream, row by row, keeping track of what the Minitel will do. */
class Writer {
  readonly out: number[] = [];
  readonly #page: Page;
  #state: CharacterState = { ...INITIAL_STATE };
  #zone: Zone = NO_ZONE;
  /** What was written in each column of the current row: a plain space can become a delimiter. */
  #written: ('space' | 'other')[] = [];
  /** The zone in effect before each column of the current row. */
  #zones: Zone[] = [];
  #current = 0;
  /** Column of the Minitel's cursor in the current row. */
  #cursor = 0;

  constructor(page: Page) {
    this.#page = page;
  }

  write(): Uint8Array {
    // FF clears rows 1 to 24; row 0 is cleared with CAN, written, and left with LF.
    this.out.push(FF, US, 0x40, 0x41, CAN);
    this.#row(0, false);
    this.out.push(LF);
    for (let row = 1; row < ROWS; row++) this.#row(row, true);
    return Uint8Array.from(this.out);
  }

  #reset(): void {
    this.#state = { ...INITIAL_STATE };
    this.#zone = NO_ZONE;
    this.#written = [];
    this.#zones = [];
    this.#cursor = 0;
  }

  /** Rewrites columns `from` to `to` of a row, from a cursor placed there with US. */
  cells(row: number, from: number, to: number): Uint8Array {
    if (!Number.isInteger(row) || row < 0 || row > LAST_ROW) throw new RangeError(`No row ${row} on the screen.`);
    const first = Math.max(0, Math.floor(from));
    const last = Math.min(COLS - 1, Math.floor(to));
    if (first > last) return new Uint8Array(0);
    this.#current = row;
    this.#reset();
    this.#cursor = first;
    this.out.push(US, 0x40 + row, 0x41 + first);
    this.#run(row, first, last);
    return Uint8Array.from(this.out);
  }

  #row(row: number, position: boolean): void {
    this.#current = row;
    const cells = this.#page.cells[row]!;
    let end = COLS - 1;
    while (end >= 0 && isVisiblyEmpty(cells[end]!)) end--;
    if (end < 0) return;
    if (position) this.out.push(US, 0x40 + row, 0x41);
    this.#reset();
    this.#run(row, 0, end);
  }

  /** Columns `from` to `end` of a row, with the Minitel cursor at `from` and the attributes as after US. */
  #run(row: number, from: number, end: number): void {
    const cells = this.#page.cells[row]!;
    for (let col = from; col <= end; col++) {
      const cell = cells[col]!;
      this.#zones[col] = this.#zone;
      if (cell.covered && this.#coveredFromLeft(row, col)) continue;
      // The Minitel's cursor can differ, after a double width partly written over: BS and HT move it
      // without changing any attribute.
      while (this.#cursor < col) {
        this.out.push(HT);
        this.#cursor++;
      }
      while (this.#cursor > col) {
        this.out.push(BS);
        this.#cursor--;
      }
      if (cell.covered && this.#coveredFromBelow(row, col)) {
        // Covered by a double height below: skip it, the character below will draw there.
        this.out.push(HT);
        this.#cursor++;
        this.#written[col] = 'other';
        continue;
      }
      // A covered cell with no double character next to it shows its background only: a space.
      if (cell.covered) this.#text({ ...cell, char: ' ', covered: false, size: 'normal', blink: false, underline: false }, col);
      else if (cell.set === 'G1') this.#mosaic(cell, col);
      else this.#text(cell, col);
      // Identical cells that follow, with nothing to change: REP (at most 63 at a time).
      if (cell.size !== 'normal') continue;
      let count = 0;
      while (col + count + 1 <= end && sameCell(cells[col + count + 1]!, cell)) count++;
      const size = cell.set === 'G1' ? 1 : textBytes(cell.char).length;
      if (count * size <= 2) continue;
      for (let left = count; left > 0; left -= 63) this.out.push(REP, 0x40 + Math.min(left, 63));
      for (let i = 1; i <= count; i++) {
        this.#written[col + i] = this.#written[col]!;
        this.#zones[col + i] = this.#zone;
      }
      col += count;
      this.#cursor += count;
    }
  }

  #coveredFromLeft(row: number, col: number): boolean {
    const left = col > 0 ? this.#page.cells[row]![col - 1]! : null;
    return !!left && !left.covered && sizeSpan(left.size).width === 2;
  }

  #coveredFromBelow(row: number, col: number): boolean {
    const below = this.#page.cells[row + 1];
    if (!below) return false;
    const under = below[col]!;
    const underLeft = col > 0 ? below[col - 1]! : null;
    return (
      (!under.covered && sizeSpan(under.size).height === 2) ||
      (!!underLeft && !underLeft.covered && underLeft.size === 'double-size')
    );
  }

  #attributes(fg: VtxColor, blink: boolean): void {
    if (fg !== this.#state.fg) this.out.push(ESC, 0x40 + fg);
    if (blink !== this.#state.blink) this.out.push(ESC, blink ? 0x48 : 0x49);
    this.#state.fg = fg;
    this.#state.blink = blink;
  }

  #mosaic(cell: Cell, col: number): void {
    if (!this.#state.g1) {
      this.out.push(SO);
      this.#state = { ...this.#state, g1: true, size: 'normal', inverse: false };
    }
    this.#attributes(cell.fg, cell.blink);
    if (cell.underline !== this.#state.disjoint) this.out.push(ESC, cell.underline ? 0x5a : 0x59);
    this.#state.disjoint = cell.underline;
    // The mosaic takes this background and starts a zone with it.
    if (cell.bg !== this.#zone.bg) this.out.push(ESC, 0x50 + cell.bg);
    this.out.push(maskToG1Code(cell.mask));
    this.#cursor += 1;
    this.#zone = { bg: cell.bg, underline: false, masked: false };
    this.#written[col] = 'other';
  }

  #text(cell: Cell, col: number): void {
    if (this.#state.g1) {
      this.out.push(SI);
      this.#state = { ...this.#state, g1: false, disjoint: false };
    }
    const newZone = cell.bg !== this.#zone.bg || cell.underline !== this.#zone.underline;
    const space = cell.char === ' ';
    const before = col > 0 && this.#written[col - 1] === 'space' ? this.#page.cells[this.#current]![col - 1]! : null;
    // A delimiter shows as a space of the new background, never underlined (STUM 1B, §1.1.1).
    const beforeLooksLikeDelimiter = before !== null && before.bg === cell.bg && !before.underline;
    if (newZone && before && (beforeLooksLikeDelimiter || !space)) {
      // Make the space before the delimiter: back one column and write it again, with the attributes it
      // was written with. Exact when it already looks like a delimiter; otherwise it takes the new zone too.
      // The new delimiter replaces whatever started a zone there: it builds on the zone to its left.
      this.out.push(BS);
      this.#delimiter(cell, this.#zones[col - 1]!);
    }
    // Otherwise, if this is not a space, the Minitel cannot change the zone here: videotexMismatches reports it.
    this.#attributes(cell.fg, cell.blink);
    if (cell.inverse !== this.#state.inverse) this.out.push(ESC, cell.inverse ? 0x5d : 0x5c);
    if (cell.size !== this.#state.size) this.out.push(ESC, 0x4c + SIZES.indexOf(cell.size));
    this.#state.inverse = cell.inverse;
    this.#state.size = cell.size;
    const plainSpace = space && cell.size === 'normal';
    if (newZone && space && (cell.bg !== this.#zone.bg || cell.underline !== this.#zone.underline)) {
      // This space is the delimiter that starts the new zone.
      this.#delimiter(cell, this.#zone);
    } else {
      this.out.push(...textBytes(cell.char));
    }
    this.#written[col] = plainSpace ? 'space' : 'other';
    // The same width as the Minitel gives it: no double height on rows 0 and 1, no double width in column 40.
    const span = sizeSpan(cell.size);
    const height = span.height === 2 && this.#current <= 1 ? 1 : span.height;
    this.#cursor += col === COLS - 1 || height !== span.height ? 1 : span.width;
  }

  /**
   * A space that starts a zone with the background and underline of `cell`. `left` is the zone to its left.
   * The Minitel gives a delimiter the zone attributes it last received (`#zone`), not those of the zone to
   * its left, which differ after a BS (STUM 1B, §1.2.4.3): an attribute that differs from either is sent,
   * so the stream reads the same both ways.
   */
  #delimiter(cell: Cell, left: Zone): void {
    const register = this.#zone;
    const bg = cell.bg !== register.bg || cell.bg !== left.bg;
    if (bg) this.out.push(ESC, 0x50 + cell.bg);
    // At least one zone attribute, even unchanged: it is what makes the space a delimiter (STUM 1B, §1.2.4.3).
    const underline = cell.underline !== register.underline || cell.underline !== left.underline;
    if (underline || !bg) this.out.push(ESC, cell.underline ? 0x5a : 0x59);
    this.out.push(SP);
    this.#zone = { bg: cell.bg, underline: cell.underline, masked: false };
  }
}

/**
 * Writes a page as a Videotex stream for a Minitel 1B (the contents of a .vdt file): FF, then row 0,
 * then each row with US, its attributes and characters, with REP for repeats.
 * Zone attributes follow the Minitel rules, so some pages cannot be shown exactly: see
 * `videotexMismatches`. Characters a Minitel cannot show become a low bar.
 */
export function encodeVideotex(page: Page): Uint8Array {
  return new Writer(page).write();
}

/**
 * Bytes that rewrite columns `from` to `to` of a row over what a Minitel shows, without clearing the
 * screen: US to the first, then the cells as `encodeVideotex` writes them. A service echoes a character
 * this way. A background or underline (zone attributes) needs a delimiter before it, which may lie outside
 * the cells, and a zone goes on over the cells after them: from 0 to 39, the whole row is exact as far as
 * `videotexMismatches` allows.
 */
export function encodeVideotexCells(page: Page, row: number, from: number, to: number): Uint8Array {
  return new Writer(page).cells(row, from, to);
}

/**
 * The cells that look different once the page goes through a Minitel: written with `encodeVideotex`,
 * then drawn by `decodeVideotex`. Typical causes: a background change on text without a space or a
 * mosaic before it, and characters outside the Minitel's sets.
 */
export function videotexMismatches(page: Page): { readonly row: number; readonly col: number }[] {
  const decoded = decodeVideotex(encodeVideotex(page));
  const cells = new Set<number>();
  for (const blinkOn of [true, false]) {
    const expected = renderPageDots(page, { blinkOn });
    const actual = renderPageDots(decoded, { blinkOn });
    for (let i = 0; i < expected.length; i++) {
      if (expected[i] !== actual[i]) {
        const x = i % SCREEN_WIDTH;
        const y = Math.floor(i / SCREEN_WIDTH);
        cells.add(Math.floor(y / CELL_HEIGHT) * COLS + Math.floor(x / CELL_WIDTH));
      }
    }
  }
  return [...cells].sort((a, b) => a - b).map((index) => ({ row: Math.floor(index / COLS), col: index % COLS }));
}
