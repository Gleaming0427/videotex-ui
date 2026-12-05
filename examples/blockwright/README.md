# Blockwright

A game made with [videotex-ui](https://github.com/Gleaming0427/videotex-ui), React and Vite. The workshop sends orders for small pieces made of mosaic characters, and you forge them block by block, against the clock.

[Play it on the demo site](https://gleaming0427.github.io/videotex-ui/play/blockwright/), [open it on StackBlitz](https://stackblitz.com/github/Gleaming0427/videotex-ui/tree/main/examples/blockwright), or run it on your computer:

```bash
npm install
npm run dev
```

## How to play

- Each mosaic character is a cell of 2 × 3 blocks. The order is shown magnified on the left, your work on the right, and both at their real size under them.
- Type 1 to 6, or tap the six buttons under the screen, to light or put out a block of the cell you are working on. The keys sit as the blocks do: 1 2 on top, 3 4 in the middle, 5 6 at the bottom. A lit button takes the ink of the cell.
- When your work matches the order, Send forges it. If a cell is wrong, it is marked in red.
- Pieces grow from one cell to six over ten orders. Wider pieces are symmetrical, like a badge.
- In the timed forge, an order scores 10 points a cell plus 1 per second left; an order that runs out of time is a miss, and the third miss ends the run. Practice has no clock.

The computer draws a new set of orders for every run. Screen readers get each order in words: which blocks are lit in each cell.

## Keys

The block buttons and the function keys are under the screen, and the hints at the bottom of the screen are buttons too. On a touch screen, the field for the blocks does not take the focus, so the phone keyboard stays closed; tap the field to type instead.

| Key | On a keyboard | What it does |
| --- | --- | --- |
| Send (Envoi) | Enter | Opens the menu choice, forges the piece, starts a new run at the end |
| Correction | Backspace | Clears the cell you are working on |
| Cancel (Annulation) | Escape | Clears the whole piece |
| Next and Back (Suite, Retour) | Page Down, Page Up | Move to the next or previous cell; turn the pages of the rules |
| Index (Sommaire) | Home | Back to the menu |
| Guide | ? | The rules; Send goes back to the forge |
| Repeat (Répétition) | End | Draws the screen again, at 1,200 baud |

## The code

- [src/game.js](src/game.js): the orders and the rules, in plain functions without React, so they can be read and tested on their own.
- [src/pages.js](src/pages.js): the backgrounds, written with `PageBuilder`: the magnified views are full and dashed mosaic characters, the real-size pieces one character per cell.
- [src/App.jsx](src/App.jsx): the screens, made with `Screen`, `StatusRow`, `BigText`, `Title`, `Menu`, `InputField`, `ProgressBar`, `KeyHint`, `Divider` and `FunctionKeys`. The block buttons are plain HTML buttons; a lit one takes its color from `COLOR_RGB`.

Blockwright and its rules were written for this example.
