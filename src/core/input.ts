// What a Minitel 1B sends to a service in Videotex mode: its keyboard, and the answers it owes the service.
//
// Keyboard codes: STUM 1B, part 2, ch. 3, §5.1 (characters and SS2 sequences) and §6 (function keys).
// Answers: SOH, identification, EOT (PRO1 ENQROM, part 2, ch. 6) and US, row, column (ESC 0x61).
import { ACCENTED, G0_SPECIAL, G2_ACCENTS, G2_SYMBOLS } from './charsets';
import { COLS } from './grid';
import { FUNCTION_KEY_CODES, SEP, type FunctionKeyName } from './keys';

const SOH = 0x01;
const EOT = 0x04;
const SS2 = 0x19;
const ESC = 0x1b;
const US = 0x1f;
const SP = 0x20;
const DEL = 0x7f;
/** Longest CSI sequence read as one; past it, the bytes come out as they are. */
const MAX_CSI = 16;

/** One thing received from a Minitel. */
export type VideotexInput =
  /** A character typed: a letter, a digit, a sign, an accented letter or a G2 symbol. */
  | { readonly type: 'char'; readonly char: string }
  /** One of the 8 function keys (SEP then its code). */
  | { readonly type: 'key'; readonly key: FunctionKeyName }
  /** The identification asked with PRO1 ENQROM: maker, type and software version, such as 'Cu<'. */
  | { readonly type: 'identity'; readonly identity: string }
  /** The cursor position asked with ESC 0x61, from 0. */
  | { readonly type: 'cursor'; readonly row: number; readonly col: number }
  /**
   * Anything else, as received: CR (the ⏎ key), other control codes, SEP 0x49 (Connexion/Fin), Protocol
   * answers (ESC 0x39 to 0x3B), CSI sequences of an extended keyboard.
   */
  | { readonly type: 'control'; readonly bytes: Uint8Array };

const KEYS: ReadonlyMap<number, FunctionKeyName> = new Map(
  Object.entries(FUNCTION_KEY_CODES).map(([name, code]) => [code, name as FunctionKeyName]),
);

/** What the 1B shows for a G0 code: its own glyphs for ↑ and line drawing, but '|' as on its keyboard. */
function g0Char(code: number): string {
  return code === 0x7c ? '|' : (G0_SPECIAL.get(code) ?? String.fromCharCode(code));
}

/** Thrown when the bytes end inside a sequence: its start waits for the next part. */
const INCOMPLETE = Symbol('incomplete');

/**
 * Reads what a Minitel sends, in parts as they arrive: a sequence cut between two parts waits for the
 * rest. A string is read as one byte per character, as WebSocket text frames carry it.
 *
 * ```ts
 * const input = new VideotexInputDecoder();
 * input.write('\x19\x42e'); // [{ type: 'char', char: 'é' }]
 * input.write('\x13A');     // [{ type: 'key', key: 'send' }]
 * ```
 */
export class VideotexInputDecoder {
  #pending: number[] = [];

  /** Adds bytes and returns what they complete, in order. */
  write(data: Uint8Array | ArrayBuffer | string): VideotexInput[] {
    const part =
      typeof data === 'string'
        ? Array.from(data, (c) => c.charCodeAt(0) & 0xff)
        : Array.from(data instanceof Uint8Array ? data : new Uint8Array(data));
    // 7 bits per character: a parity bit, if any, is dropped.
    const bytes = this.#pending.concat(part.map((b) => b & 0x7f));
    const out: VideotexInput[] = [];
    let i = 0;
    while (i < bytes.length) {
      try {
        i += this.#one(bytes, i, out);
      } catch (error) {
        if (error !== INCOMPLETE) throw error;
        break;
      }
    }
    this.#pending = bytes.slice(i);
    return out;
  }

  /** Ends the stream: an unfinished sequence comes out as control bytes. */
  flush(): VideotexInput[] {
    const rest = this.#pending;
    this.#pending = [];
    return rest.length > 0 ? [{ type: 'control', bytes: Uint8Array.from(rest) }] : [];
  }

  /** Reads one item at `i`, adds it to `out` and returns how many bytes it used. */
  #one(bytes: readonly number[], i: number, out: VideotexInput[]): number {
    const at = (offset: number): number => {
      const b = bytes[i + offset];
      if (b === undefined) throw INCOMPLETE;
      return b;
    };
    const control = (length: number): number => {
      out.push({ type: 'control', bytes: Uint8Array.from(bytes.slice(i, i + length)) });
      return length;
    };
    const b = at(0);
    if (b >= SP && b < DEL) {
      out.push({ type: 'char', char: g0Char(b) });
      return 1;
    }
    switch (b) {
      case SEP: {
        const key = KEYS.get(at(1));
        if (!key) return control(2);
        out.push({ type: 'key', key });
        return 2;
      }
      case SS2: {
        const code = at(1);
        const accent = G2_ACCENTS.get(code);
        if (accent === undefined) {
          const symbol = G2_SYMBOLS.get(code);
          if (symbol === undefined) return control(2);
          out.push({ type: 'char', char: symbol });
          return 2;
        }
        // An accent is typed before its letter, and shows once the letter is typed (STUM 1B, part 1, ch. 4, §2.4).
        const letter = at(2);
        if (letter < SP || letter >= DEL) return control(2);
        const base = g0Char(letter);
        const accented = (base + accent).normalize('NFC');
        // As on the screen: an accent on a letter with no accented form gives the letter alone.
        out.push({ type: 'char', char: ACCENTED.includes(accented) ? accented : base });
        return 3;
      }
      case SOH: {
        // SOH, three characters, EOT: the identification.
        const id = [at(1), at(2), at(3)];
        if (id.every((c) => c >= SP && c < DEL) && at(4) === EOT) {
          out.push({ type: 'identity', identity: String.fromCharCode(...id) });
          return 5;
        }
        return control(1);
      }
      case US: {
        const row = at(1) - 0x40;
        const col = at(2) - 0x41;
        if (row >= 0 && row <= 24 && col >= 0 && col < COLS) {
          out.push({ type: 'cursor', row, col });
          return 3;
        }
        return control(1);
      }
      case ESC: {
        const next = at(1);
        // Protocol answers: PRO1, PRO2 and PRO3 carry one, two and three bytes more.
        if (next >= 0x39 && next <= 0x3b) return control(next - 0x39 + 3);
        if (next === 0x5b) {
          // CSI: parameters, then a final byte from 0x40 to 0x7E.
          let end = 2;
          while (at(end) < 0x40 && end < MAX_CSI) end++;
          return control(end + 1);
        }
        return control(2);
      }
      default:
        return control(1);
    }
  }
}
