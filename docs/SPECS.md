# Specifications used by the code

Every technical value used by the core (`src/core`) and the components, with its source. Checked on 2026-11-27 for [step 1](https://github.com/Gleaming0427/videotex-ui/issues/1).

## Sources

- **[STUM]** *Spécifications techniques d'utilisation du Minitel 1B*, Direction générale des Télécommunications, approved on 21 November 1986. Copy on the Internet Archive: [item page](https://archive.org/details/specifications-techniques-utilisation-minitel-1b), [OCR text](https://archive.org/stream/minitel-stum1b/minitel-stum1b_djvu.txt). References below are "part, chapter, section" of that document. Tables and figures are images: they were read on the scanned PDF of the same item ("…Minitel 1B_text.pdf", 4.4 MB), which is not kept in this repository.
- **[STUM web]** [STUM1B online transcription](https://jbellue.github.io/stum1b/) by jbellue. Derived from the STUM, used to cross-read it, not as an independent source. Its drawings of the C0 and C1, G0, G1 and G2 tables (in its [repository](https://github.com/jbellue/stum1b), `img/p92`, `p100`, `p101`, `p103`) were used for the stream codes of step 14.
- **[Wikipédia]** [« Minitel »](https://fr.wikipedia.org/wiki/Minitel), French Wikipedia.
- **[Minitel1B_Hard]** [eserandour/Minitel1B_Hard](https://github.com/eserandour/Minitel1B_Hard), an Arduino library that drives real Minitel 1B terminals (`graphic()` function).
- **[MiEdit]** [Zigazou/miedit](https://github.com/Zigazou/miedit), a Minitel page editor with its own Minitel emulator (commit `fad284c`, February 2024). Used to read our streams back (see "Checked against MiEdit"), not as a source for the values.

Status: **verified** = stated in the STUM (plus another source when there is one); **our choice** = not in the sources, chosen by us; **simplified** = the STUM rule is known but the code does something simpler.

## Screen

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Grid | 40 columns × 25 rows (00 to 24) | `grid.ts` | STUM 1-3 §2.2.1; Wikipédia | Verified |
| Row 0 | Service row for network messages: columns 1–36 for messages, 37–40 for the terminal status ("F" or "C" in column 39) | `regions.ts` (`STATUS_COLS`), `StatusRow` | STUM 1-3 §2.2.1, §2.4.4 | Verified. `StatusRow` keeps to columns 1–36 (fixed on 2026-12-01: its right-hand text ended in column 39, where a Minitel and MiEdit draw their state letter) |
| Row 0 overflow | Every character after the 40th is shown in column 40 | `builder.ts` | STUM 2-2 §1.2.5.3 | Verified (fixed on 2026-11-27: was dropped) |
| Cell | 8 × 10 dots in 40-column mode; a glyph is usually 5 × 7 dots | `grid.ts` | STUM 1-3 §2.2.2 | Verified. The screen size of 320 × 250 dots follows from it |
| Line wrap | The 41st character of a row goes to the first column of the next row | `builder.ts` | STUM 2-2 §1.2.5.3 | Verified |
| Past row 24 | In page mode (the default), moving down from row 24 goes to row 01, same column; scroll mode moves the screen up instead | `builder.ts` | STUM, cursor movement and §2.4.7 (page and scroll modes) | Our choice: `PageBuilder` drops the text instead, so it never overwrites the top of the page |

## Mosaics (G1)

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Cell division | 6 blocks, 2 columns × 3 rows | `mosaic.ts` | STUM 1-3 §2.3.2 (6 blocks; 2 × 3 follows from the disjoint bars); Wikipédia (2 × 3) | Verified |
| Block heights | 3, 4 and 3 dots | `mosaic.ts` | STUM 1-3 §2.3.2: no figures in the text, but the drawing of a mosaic has rows in a 3 : 4 : 3 ratio | Verified on the drawing |
| Switching sets | SO selects G1 for the codes of columns 2 to 7, SI returns to G0 | `videotex.ts` | STUM 2-2 §1.2.3.3 | Verified |
| Columns 4 and 5 of G1 | Blank, except the full block at 0x5F | `videotex.ts` | STUM 2-2, schéma 2.6 (document page 101, transcription drawing) | Verified |
| Bit of each block | Bits 0 to 4 then bit 6, in reading order: 0x21 top left, 0x22 top right, 0x24 middle left, 0x28 middle right, 0x30 bottom left, 0x60 bottom right | `mosaic.ts` | STUM 2-2, schéma 2.6 (G1 table, document page 101); Minitel1B_Hard `graphic()` | Verified |
| Full block | 0x5F; 0x7F (DEL) is not a mosaic | `mosaic.ts` | STUM 2-2, schéma 2.6; Minitel1B_Hard | Verified (fixed on 2026-11-27: was 0x7F) |
| Disjoint mode | Selected by the underline (lignage) attribute on mosaic characters; 2 vertical bars of background on the left of each column and 3 horizontal bars at the bottom of each row, about 1 dot wide | `builder.ts`, `mosaicStyle.ts` | STUM 1-3 §2.3.2 (text and drawing); 2-2 §1.2.4.1 | Verified (fixed on 2026-11-27: the vertical bars were on the right) |

## Colors

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Codes | 0 black, 1 red, 2 green, 3 yellow, 4 blue, 5 magenta, 6 cyan, 7 white | `palette.ts` | STUM 2-2 §1.2.4.1 (ESC 4/0–4/7 foreground, 5/0–5/7 background); Wikipédia | Verified |
| Grey levels | Black 0 %, blue 40 %, red 50 %, magenta 60 %, green 70 %, cyan 80 %, yellow 90 %, white 100 % | `palette.ts`, `videotex.css` | STUM 1-3 §2.4.3 ("given as an indication"); Wikipédia (same order) | Verified (fixed on 2026-11-27: was 8 evenly spaced levels) |
| Color values | Pure RGB primaries and mixes | `palette.ts` | Not in the STUM 1B (a monochrome terminal) | Our choice |

## Attributes

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Character attributes | Foreground color, blinking, height, width, inverse; on mosaics also background color and disjoint | `cell.ts` | STUM 2-2 §1.1.3 | Verified |
| Zone attributes | Background color (text), masking, underline (text), set by delimiters: the first space after a zone attribute, or a mosaic for the background; a delimiter shows as a space, never underlined or blinking | `videotex.ts`; `cell.ts` | STUM 2-2 §1.1.3, §1.2.4.3 | Verified in `decodeVideotex` and `encodeVideotex`. Simplified in `PageBuilder`: every cell carries its own attributes (see below) |
| Attributes a delimiter takes | The zone attributes the terminal last received, changed by those received since: "Le logiciel des Minitel ne relit pas la mémoire de page". They are not those of the zone to the left of the delimiter, which differ after BS, HT, LF, VT or CSI. US resets them; they show from the next delimiter | `videotex.ts` | STUM 2-2 §1.2.4.3, §1.2.5.3 | Verified (fixed on 2026-12-01: a delimiter took the zone to its left). The encoder sends every attribute that differs from either, so both readings agree |
| Double-size delimiter | Written on every position the double size covers: on the row above it starts the same zone | `videotex.ts` | STUM 2-2 §1.1.3, note 2 | Verified (fixed on 2026-12-01: the copy above started no zone) |
| On mosaics | No size, no inverse; blinking applies; underline means disjoint | `builder.ts` | STUM 2-2 §1.2.4.1 | Verified |
| Double height | The character is drawn from the bottom: it sits on the cursor row and covers the row above | `builder.ts` | STUM 2-2 §1.2.4.2 | Verified |
| Rows 0 and 1 | Double height and double size are ignored there; double width is not | `builder.ts` | STUM 2-2 §1.2.4.2 | Verified (fixed on 2026-11-27: double size became double width) |
| Column 40 | Double width is drawn at normal width | `builder.ts` | STUM 2-2 §1.2.5.3 | Verified (fixed on 2026-11-27: the character wrapped) |
| Blinking | About 0.5 Hz | `videotex.css` | STUM 2-2 §1.1.2 | Verified (fixed on 2026-11-27: was 1 Hz) |
| Masking | Masked zones show their background until ESC 0x23 0x20 0x5F reveals the whole screen (ESC 0x23 0x20 0x58 masks it again) | `videotex.ts` | STUM 2-2 §1.2.4.4 | Verified in `decodeVideotex`; a page keeps only what is shown |

## Characters

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Accents | 15 lowercase accented letters: à è ù é â ê î ô û ä ë ï ö ü ç; no accented capitals in the usual set; œ and Œ through SS2 | (not checked by `PageBuilder`) | STUM 2-2 §1.2.3.2; 1-3 §2.3.1 | Verified. The demo writes capitals without accents |
| Accent coding | SS2 (1/9), accent from G2 column 4, then the letter: é = 1/9 4/2 6/5; an accent on a letter without an accented form shows the letter alone | `videotex.ts` | STUM 2-2 §1.2.3.2 | Verified |
| G2 symbols | SS2 then 0x23 £, 0x24 $, 0x26 #, 0x27 §, 0x2C ←, 0x2D ↑, 0x2E →, 0x2F ↓, 0x30 °, 0x31 ±, 0x38 ÷, 0x3C ¼, 0x3D ½, 0x3E ¾, 0x6A Œ, 0x7A œ, 0x7B ß; any other G2 code shows a low bar | `videotex.ts` | STUM 2-2 §1.2.3.2 and §1.2.3.4, schéma 2.8 (document page 103, transcription drawing); Minitel1B_Hard | Verified |
| G0 differences | 0x5E is an up arrow; 0x60 and 0x7E are horizontal lines, 0x7B, 0x7C and 0x7D vertical lines at a quarter, half and three quarters of the cell | `videotex.ts`, `font.ts` | STUM 2-2, schéma 2.5 (document page 100, transcription drawing); STUM 2-2, mixed mode, characters of row 00 (0x7D is the right vertical bar, 0x7C the middle one) | Verified on the drawing. Our choices: the Unicode characters (↑ ─ ‾ ▏ │ ▕) and the exact dots of the lines |

## Streams

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Attribute codes | ESC then 0x40–0x47 foreground, 0x50–0x57 background, 0x48 blinking, 0x49 steady, 0x4C–0x4F sizes, 0x58 mask, 0x5F unmask, 0x59 and 0x5A end and start of lining, 0x5C normal, 0x5D inverse | `videotex.ts` | STUM 2-2 §1.2.4, schéma 2.4 (C1 table, document page 92); Minitel1B_Hard | Verified |
| Cursor | US then 0x40 + row and 0x40 + column (US 0x45 0x59 is row 5, column 25); CSI row ; column H; BS, HT, LF, VT, CR; CSI A, B, C, D, J, K, P, @, M, L | `videotex.ts` | STUM 2-2 §1.2.5 | Verified |
| Separators | US, RS and FF go back to G0, white on black, normal size; FF clears rows 1 to 24 with black mosaics | `videotex.ts` | STUM 2-2 §1.2.5.2-3 | Verified |
| Row 0 | Reached only with US 0x40; LF goes back to the earlier position with the earlier attributes | `videotex.ts` | STUM 2-2 §1.2.5.3 | Verified |
| Repetition | REP then 0x40 + n repeats the last character n times, with the current attributes | `videotex.ts` | STUM 2-2 §1.2.6.1 | Verified |
| Filtering | NUL ignored everywhere; protocol sequences (ESC 0x39, 0x3A, 0x3B and their 1 to 3 bytes) and SEP X skipped; a C0 code inside a sequence ends it and is handled | `videotex.ts` | STUM 2-2 §1.2.7-8; 2-6 (Protocol language) | Verified |
| Scrolling | Page mode only: past row 24, writing goes back to row 1 | `videotex.ts` | STUM 2-2 §1.2.5.3 | Simplified: scroll mode is not decoded |
| Cursor | Hidden at start; 0x11 shows it, 0x14 hides it. Its cell alternates, character and background, with the complementary colors (7 − color, as colors are red, green and blue bits); one cell only | `videotex.ts`, `render.ts`, `Screen` | STUM 2-2 §1.2.2, §1.2.6.4 | Verified. The pace of the alternation is not given: our choice, the blinking period |
| Answers to the service | ESC 0x61: US, 0x40 + row, 0x40 + column. PRO1 ENQROM (ESC 0x39 0x7B): SOH, maker, type, software version, EOT; `Cu<` by default, a value listed for the Minitel 1B | `videotex.ts` | STUM 2-2 §1.2.6.2; 2-6 §6.1, §6.2; 1-1 §4 | Verified |
| Bell | BEL: a sound of less than a second | `videotex.ts` (`bells`), `useVideotexSocket` (`onBeep`) | STUM 2-2 §1.2.6.1 | Verified. The sound of the demo (880 Hz, 0.25 s) is our choice |

### Checked against MiEdit

[Step 14](https://github.com/Gleaming0427/videotex-ui/issues/14) asks for an exported page to read back identically in MiEdit. `scripts/check-miedit.mjs` runs MiEdit's emulator in Chrome on streams made by `encodeVideotex`, and compares what it draws, cell by cell, with `decodeVideotex`: character or mosaic, colors once inverted, underline or disjoint, blinking, and which part of a double size. Row 0, columns 37 to 40 are left out: they belong to the terminal, which shows its state there (STUM 1-3, "La rangée 00"); MiEdit, like a Minitel, draws its "C" or "F" in column 39.

```bash
npm run build
npm run check:miedit -- path/to/miedit
```

Result on 2026-12-01, MiEdit commit `fad284c`:

- the 16 demo pages, as backgrounds and with their components drawn over them: identical;
- 7 pages, one per feature, and 600 random pages, 300 of them with double sizes, which often overlap: identical, except for the cells below.

| Difference | Why | Who follows the STUM |
| --- | --- | --- |
| §, ß, ä, ö, ü show as a low bar in MiEdit | MiEdit's G2 table lacks them (`constant.js`, "g2" states) | videotex-ui (STUM 2-2 §1.2.3.2, schéma 2.8) |
| Double width on row 0 is drawn at normal width in MiEdit | MiEdit ignores every size on row 0 | videotex-ui: only double height and double size are ignored on rows 0 and 1 (STUM 2-2 §1.2.4.2; row 0 is decoded as Videotex in every mode, STUM 1-3) |
| Half of a double size whose other half another double size wrote over: MiEdit still shows it, `decodeVideotex` leaves it blank | A `Page` cell cannot hold half a character | MiEdit, as a Minitel memory keeps that half. See "Known simplifications" |
| Top half of an inverse double height: MiEdit draws it in the background of its own row, videotex-ui in the colors of the bottom half | The renderers draw a double size as one character | MiEdit, when the two rows have different backgrounds. See "Known simplifications" |

Before this check, `decodeVideotex` gave a delimiter the zone to its left, so text written after a cursor move could get another background or underline than in MiEdit, and `encodeVideotex` relied on that reading. The STUM sides with MiEdit (see "Attributes a delimiter takes" above): both were fixed.

## Function keys

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Keys | Envoi, Retour, Répétition, Guide, Annulation, Sommaire, Correction, Suite (plus Connexion/Fin, for the modem) | `keys.ts` | STUM 2-3 §6 | Verified |
| Codes | SEP (0x13) then 0x41 Envoi, 0x42 Retour, 0x43 Répétition, 0x44 Guide, 0x45 Annulation, 0x46 Sommaire, 0x47 Correction, 0x48 Suite | `keys.ts` | STUM 2-3 §6 | Verified |
| Look | Function keys differ in shape and color; Envoi is green | `videotex.css` | STUM 1-4 §2.4 | Verified (our Send key is green) |
| Layout | Two rows of four: Sommaire, Annulation, Retour, Répétition, then Guide, Correction, Suite, Envoi | `keys.ts` | STUM 1-4, keyboard photos (Matra, RTIC and Telic models) | Partly verified (fixed on 2026-11-27: was two columns): two rows of four on all three models, with Sommaire and Annulation first on the top row and the green Envoi last on the bottom row; the other labels are not legible in the photos |
| Keyboard shortcuts | Enter for Envoi, Escape for Annulation… | `keys.ts` | — | Our choice |
| Codes sent by the keyboard | Characters as G0 codes; £ § ° ± ← → ↓ ÷ Œ œ ß as SS2 then their G2 code; an accented letter as the accent (SS2, then 0x41 grave, 0x42 acute, 0x43 circumflex, 0x48 diaeresis, 0x4B cedilla) then the letter; ⏎ as CR. ¼ ½ ¾ are not on the keyboard | `videotex.ts` (`keyboardBytes`) | STUM 2-3 §5.1 (tables of the codes sent in Videotex mode) | Verified |
| Reading what a Minitel sends | The same codes read back: an accent and the letter after it give one character (`é`), and an accent on a letter with no accented form gives the letter, as on the screen; the function keys; SOH, 3 characters, EOT as the identification; US, row, column as the cursor position. Anything else (CR, SEP 0x49 Connexion/Fin, Protocol answers ESC 0x39 to 0x3B with 1 to 3 bytes, CSI sequences) is passed on as it is. The 8th bit, a parity bit, is dropped | `input.ts` (`VideotexInputDecoder`) | STUM 2-3 §5.1, §6; 2-6 (Protocol); 2-2 §1.2.6.2 | Verified. Dropping the 8th bit: our choice, the characters having 7 bits (see Line) |
| Keys of a form | While a page has input zones, `VideotexSession` handles: Correction (erases the character before the cursor; on an empty zone the key goes to the service), Annulation (erases the zone; same), \*Annulation (erases every zone, cursor at the start of the first), Suite and Retour (next and previous zone), Répétition (shows the page again with what was typed). Envoi, Sommaire, Guide and the other starred keys go to the service, with the values typed | `session.ts` | STUM 1-4 §2.4, table "Usage des touches de fonction" ("phase de saisie d'un formulaire" and "phase de réponse du service"); the STUM refers to the DGT document "Recommandations aux partenaires Télétel - Utilisation des touches de fonction du Minitel" for the details, which we have not read | Verified for what the table says. Our choices: from the last zone Suite goes to the first and Retour from the first to the last; Suite and Retour go to the service when a page has fewer than two zones; a \* typed just before a function key is taken out of the zone and makes it a starred key |
| Echo | A typed character is written back in its zone by the service: US to its place, then the character. The Minitel itself does not show what is typed while connected | `session.ts` | STUM 1-4 §3.3 (local echo: "En connecté, l'écho des caractères émis par le terminal est en général effectué par le serveur ou le point d'accès vidéotex"); 2-1 §1.1.2 (standard switching: the network sends each character back, and the modem gives it to the screen) | Verified |

## Line

| Topic | Value in the code | Where | Source | Status |
| --- | --- | --- | --- | --- |
| Speed | 1,200 baud to the Minitel, 75 baud back | `reveal.ts` | STUM 2-1 §3.1; Wikipédia | Verified |
| Character format | Start bit, 7 data bits, even parity, stop bit: 10 bits, so 120 characters per second at 1,200 baud | `reveal.ts` | STUM 2-1 §2.1; STUM web ("120 caractères par seconde") | Verified |

## Known simplifications

- **Parallel attributes**: in a `Page`, each cell carries its own colors and attributes. A Minitel uses zone attributes for the background, underline and masking, which change on a delimiter. The stream decoder applies them strictly, then stores the result in the cells; the encoder writes the delimiters back ([step 14](https://github.com/Gleaming0427/videotex-ui/issues/14)). `PageBuilder` does not enforce them, so a page can have what a Minitel cannot show (a background change on text with no space before it): `videotexMismatches` lists those cells.
- **Overlapping double sizes**: writing over part of a double-size character does not clear its other parts. Pages where double-size characters overlap may not re-encode exactly. A Minitel keeps showing the half that is left; a `Page` cell cannot hold half a character, so `decodeVideotex` leaves it blank.
- **Inverse double sizes**: on a Minitel each half of a character is drawn with the background of its own row, so the top half of an inverse double height takes the background of the row above. The renderers draw the whole character in the colors of its bottom half; they differ only when the two rows have different backgrounds at that place.
- **Font**: Videotex UI (`font.ts`) follows the STUM's 5 × 7 glyph in an 8 × 10 cell ([step 12](https://github.com/Gleaming0427/videotex-ui/issues/12)). Our choices: the glyph shapes, drawn for the project and not taken from a terminal's character generator; the glyph in columns 1 to 5 of the cell, the baseline under row 7, descenders on rows 8 and 9, accents on rows 0 and 1. Characters outside the font fall back to the system's monospace font.

## Still open

- **Function keys**: the positions of Retour, Répétition, Guide, Correction and Suite in the block are not legible in the STUM photos; a photo of a real Minitel 1B would settle them.
