# Changelog

Notable changes for each version. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). Until 1.0, a minor version may change the API.

## Unreleased

### Added

- In the repository, not in the package: `examples/pylon-duel`, a game against the computer made with the public API only (sealed bids to power seven pylons; Send, Correction, Cancel, Index, Next, Back, Guide and Repeat), to open on StackBlitz or run with `npm run dev`.
- In the repository, not in the package: `examples/blockwright`, a game made with the public API only, where you forge mosaic characters to order, block by block with the keys 1 to 6 or six buttons under the screen, in a timed run or in practice; to open on StackBlitz or run with `npm run dev`.
- The demo site has a Games section, and the two games can be played there: `play/pylon-duel/` and `play/blockwright/`. Each page is built from its folder in `examples/`, unchanged, with the library of the repository.

### Changed

- `Screen`, DOM renderer: the progressive display shows each cell from one animation frame loop, instead of a CSS animation per cell. Each cell shows at the same time as before, at the next frame; the browser no longer goes through about a thousand animations at every frame. On the demo, in Lighthouse with a slowed-down phone, the main-thread work went from 3.7–4.0 s to 1.5–2.1 s and the total blocking time from 300–350 ms to 110–200 ms (three runs each). A timed cell carries its time in `data-vtx-at` (was `animation-delay`) and gets `data-vtx-shown` when it shows. Without motion (`prefers-reduced-motion`) the page shows at once, as before; so does a page rendered on a server and shown without scripts, in browsers that support the `scripting` media feature.

## 0.2.1 (2026-12-02)

### Added

- Live services: `useVideotexSocket(url, options)` connects a screen to a Videotex service over a WebSocket. What arrives is drawn at 1,200 baud by default; function keys and typed text go back as a Minitel keyboard sends them. The demo can connect to a service.
- `VideotexTerminal`: a Minitel connected to a service, in one component: screen with its cursor, function keys, and an input over the screen that brings up the keyboard of a phone.
- Like a Minitel, the connection answers the service: cursor position (ESC 0x61) and identification (PRO1 ENQROM, `Cu<` by default); it shows the cursor (0x11, 0x14) and rings (`onBeep`, on BEL). `useVideotexSocket` gives `cursor` and `inputProps`, and takes `onBeep` and `identity`.
- `Screen` takes `cursor`: the cell alternates with its complementary colors, in the DOM and the canvas renderers. `renderPage` takes `cursor` and `cursorOn`.
- `VideotexDecoder`: draws a stream that arrives in parts; a sequence cut between two parts waits for the rest. It gives the cursor, the count of BEL codes, and the answers to send (`takeReplies`).
- `keyboardBytes(text)` and `functionKeyBytes(key)`: the bytes a Minitel keyboard sends (STUM 1B, part 2, ch. 3, §5.1 and §6).
- `videotex-ui/element`: `<videotex-screen>`, a custom element without React, for any framework or plain HTML. It draws a page, a .vdt file or a stream on a canvas, progressively and with blinking, and keeps the text for screen readers.
- `videotex-ui/server`: Minitel services written with the React components. `VideotexSession` sends a page drawn from a React tree with one `Screen` (or a `Page`), echoes what is typed in its `InputField` and `TextArea` zones, and handles Correction, Annulation, \*Annulation, Suite, Retour and Répétition as the STUM 1B recommends to services; the other keys come out as events with the values typed. Each echo is checked against what a Minitel 1B would show. `update` sends only the cells that change, for a message or a clock. `renderToPage` and `renderToVideotex` draw a tree without a session.
- `VideotexInputDecoder`: reads what a Minitel sends: characters (an accent and its letter as one), function keys, its identification, its cursor position, and other codes as they are.
- `encodeVideotexCells(page, row, from, to)`: rewrites some cells of a row in place, without clearing the screen.
- `useCameraMosaic(options)`: the camera of the device in mosaic characters, about 10 pictures a second; the video stays in the browser. The demo has a camera section.
- In the repository, not in the package: `examples/service`, a Minitel service over WebSocket to run with `npm start`; and `examples/vite`, a small service made with videotex-ui, to open on StackBlitz or run with `npm run dev`.

### Changed

- `pageToPlainText` leaves out the cells a double-size character covers, so a word in double width reads as one word ("HELLO", was "H E L L O"). `Screen` gives this text to screen readers.

### Fixed

- `TextArea` used on its own: a row of dots no longer shows above the first line.

## 0.2.0 (2026-12-01)

### Added

- Six components, each one usable on a screen and on its own, with its shadcn registry item:
  - `KeyHint`: a function key hint, as at the bottom of Minitel pages, the key name in inverse (green for Send) then what it does; a button with `onPress`.
  - `ProgressBar`: a progress bar drawn with mosaic characters, moving by half a cell, announced as a `progressbar`.
  - `BigText`: big text drawn with mosaic characters from the font, one sixel per dot, 3 × 4 cells per character; a heading with `level`.
  - `Table`: rows and columns of text, with headers, right alignment, column colors and dot leaders; screen readers get a real table with the full texts.
  - `Divider`: a horizontal line of mosaics, thin, thick or dashed (disjoint).
  - `TextArea`: a multi-line input zone that wraps character by character and refuses line breaks, so Enter still reaches `FunctionKeys`.
- `npm run check:miedit` (development only, not in the package): reads streams made by `encodeVideotex` with the emulator of MiEdit, a Minitel page editor, and compares them cell by cell. Results in `docs/SPECS.md`.
- Core functions behind them: `keyHintRegion`, `progressRegion`, `progressSteps`, `progressPercent`, `bigTextMasks`, `bigTextRegion`, `tableRegion`, `tableWidth`, `dividerRegion`, `textAreaRegion`. `bigTextMasks(text)` also writes big text into a page with `PageBuilder.mosaicBlock`.
- Videotex UI, the project's own pixel font: 5 × 7 glyphs in the 8 × 10 cell, 134 characters: ASCII, the French accented lowercase letters (à â ä ç è é ê ë î ï ô ö ù û ü), œ, Œ, the line drawing of the Minitel G0 set (─ ‾ ▏ │ ▕), the arrows and a few signs (£ § « ° ± · » × ß ÷ ’ €). It is embedded in `videotex-ui/styles.css` and used by default, under the SIL Open Font License 1.1 (`OFL.txt`, also copied by the shadcn CLI).
- `glyphBitmap(char)`, `FONT_CHARACTERS`, `FONT_FAMILY` and `FONT_BASELINE`: the dots of each glyph, for custom renderers.
- Canvas renderer: `<Screen renderer="canvas">` draws the exact 320 × 250 dots, scaled up without blur, with progressive display and blinking. It draws the same picture as the DOM screen, dot for dot.
- `renderPage(page, options)`: the page as RGBA pixels, without a browser; `renderPageDots(page, options)`: the palette index of each dot; `hasBlinking(page)`. `pageToPng(page, options)` and `drawPage(canvas, page, options)` in the browser.
- `CellGrid` takes `origin`, the screen row and column of its first cell: on a screen, its cells then show in turn during a progressive display. `ScreenLayer` type.
- Videotex streams (.vdt): `decodeVideotex(stream)` draws a stream like a Minitel 1B, zone attributes and delimiters included; `encodeVideotex(page)` writes a page as a stream; `videotexMismatches(page)` lists the cells a Minitel cannot show exactly.

### Changed

- `StatusRow` on a screen keeps to columns 1 to 36 of row 0: its right-hand text now ends in column 36. Columns 37 to 40 belong to the terminal, whose "F" or "C" in column 39 hid the last character. `STATUS_COLS` gives that width.
- During a progressive display, the components on a screen (`Title`, `StatusRow`, `Menu`, `InputField`, `Frame`, `Mosaic`) are sent with the page: their characters count in the line time and show in turn, instead of all at once at the end. They can be used once the display has ended, as before.
- `--vtx-font-scale` and `--vtx-font-stretch` default to 1, as the font is drawn for the cell (VT323 needed 1.35 and 1.4).
- Components used on their own default to 20px (`--vtx-ui-size`, was 24px), so one dot of the font is 2 pixels. Titles lose their extra letter spacing.
- The package license is `MIT AND OFL-1.1`: MIT for the code, OFL for the font.

### Removed

- VT323: the stylesheet no longer names it, and the demo no longer loads it.

### Fixed

- `decodeVideotex`: a delimiter takes the zone attributes the terminal last received (US, RS and FF reset them), not those of the zone to its left, as the STUM says the Minitel does not read its page memory back. A double-size delimiter now starts its zone on the row above too. Text written after a cursor move could get the wrong background or underline.
- `encodeVideotex`: a delimiter written back over a space (after BS) states every zone attribute that differs from the last ones sent or from the zone to its left. Streams read back the same in MiEdit, whose emulator follows the STUM on this point.
- `InputField` on a screen: when the parent changed the value (for example cleared it), the blinking cursor could stay where the old value ended. It now stops at the end of the value.

## 0.1.1 (2026-11-30)

### Changed

- README: the note saying the package was not published yet is gone, and a new example shows a 404 page.

## 0.1.0 (2026-11-27)

First version.

### Added

- Videotex core in plain TypeScript: 40 × 25 grid, 8 colors and their grey levels, 2 × 3 mosaics with their G1 codes, `PageBuilder`, reveal timing at 1,200 baud, function key codes, picture to mosaic conversion.
- React components: `Screen`, `FunctionKeys`, `Title`, `StatusRow`, `Frame`, `InputField`, `Menu` and `Mosaic`. All except `Screen` and `FunctionKeys` work both on a screen and on their own.
- Stylesheet: `videotex-ui/styles.css`.
- ES modules only, with types for every TypeScript `moduleResolution` (`bundler`, `node16`, `nodenext`), the stylesheet included.
- Support for React Server Components: the components are client components, and the core can run on the server.
- shadcn registry: one item per component, and `videotex-ui` for all of them.
- Technical values checked against the Minitel 1B specifications (STUM), with their sources in `docs/SPECS.md`.
- Legal checks in `docs/LEGAL.md`: trademark notice in the README, and the VT323 font served by the site rather than by Google.
