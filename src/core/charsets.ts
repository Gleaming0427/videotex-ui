// Character sets of the Minitel 1B, shared by the screen decoder and the keyboard decoder.
// Not part of the public API.

/** G0 codes the Minitel draws differently from ASCII: an arrow and line drawing (STUM 1B, schéma 2.5). */
export const G0_SPECIAL: ReadonlyMap<number, string> = new Map([
  [0x5e, '↑'],
  [0x60, '─'],
  [0x7b, '▏'],
  [0x7c, '│'],
  [0x7d, '▕'],
  [0x7e, '‾'],
]);
/** Symbols of the G2 set, called with SS2 (STUM 1B, schéma 2.8, VGP5). */
export const G2_SYMBOLS: ReadonlyMap<number, string> = new Map([
  [0x23, '£'],
  [0x24, '$'],
  [0x26, '#'],
  [0x27, '§'],
  [0x2c, '←'],
  [0x2d, '↑'],
  [0x2e, '→'],
  [0x2f, '↓'],
  [0x30, '°'],
  [0x31, '±'],
  [0x38, '÷'],
  [0x3c, '¼'],
  [0x3d, '½'],
  [0x3e, '¾'],
  [0x6a, 'Œ'],
  [0x7a, 'œ'],
  [0x7b, 'ß'],
]);
/** Accents of G2, as Unicode combining marks: SS2, accent, letter (STUM 1B, §1.2.3.2). */
export const G2_ACCENTS: ReadonlyMap<number, string> = new Map([
  [0x41, '̀'],
  [0x42, '́'],
  [0x43, '̂'],
  [0x48, '̈'],
  [0x4b, '̧'],
]);
/** The accented letters of a Minitel 1B; there are no accented capitals (STUM 1B, §1.2.3.2). */
export const ACCENTED = 'àâäéèêëîïôöùûüç';
/** Drawn for a G2 code the Minitel cannot show: "a low horizontal bar" (STUM 1B, §1.2.3.4). */
export const UNKNOWN = '_';
