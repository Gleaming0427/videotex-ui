# Pylon Duel

A game against the computer made with [videotex-ui](https://github.com/Gleaming0427/videotex-ui), React and Vite. A telegraph line crosses the country on seven pylons, and you and the Operator bid charge, in secret, to power them.

[Play it on the demo site](https://gleaming0427.github.io/videotex-ui/play/pylon-duel/), [open it on StackBlitz](https://stackblitz.com/github/Gleaming0427/videotex-ui/tree/main/examples/pylon-duel), or run it on your computer:

```bash
npm install
npm run dev
```

## How to play

- Each pylon is worth 1 to 5 points. You and the Operator each start with 20 units of charge.
- The pylons come up one at a time, from left to right. Type how much charge you put on the pylon in play, then Send. The Operator has already chosen.
- The higher bid powers the pylon and scores its points. Only the winner pays its bid.
- On a tie, the pylon stays dark and both players pay.
- Two pylons side by side powered by the same player make a link: 1 more point.
- After the seventh pylon, the higher score wins. On equal scores, the one with more charge left wins.

The Operator knows the value of every pylon and how much charge you have left, as you know its charge. It does not know your bid.

## Keys

The function keys are under the screen, and the hints at the bottom of the screen are buttons too.

| Key | On a keyboard | What it does |
| --- | --- | --- |
| Send (Envoi) | Enter | Opens the menu choice, sends your bid, starts a new game at the end |
| Correction | Backspace | Erases the last digit of your bid |
| Cancel (Annulation) | Escape | Clears your bid |
| Index (Sommaire) | Home | Back to the menu |
| Next and Back (Suite, Retour) | Page Down, Page Up | Turn the pages of the rules |
| Guide | ? | The rules; Send goes back to the game |
| Repeat (Répétition) | End | Draws the screen again, at 1,200 baud |

## The code

- [src/game.js](src/game.js): the rules and the Operator's way of playing, in plain functions without React, so they can be read and tested on their own.
- [src/pages.js](src/pages.js): the backgrounds, written with `PageBuilder`: the pylons are mosaic characters from `bitmapToMasks`.
- [src/App.jsx](src/App.jsx): the screens, made with `Screen`, `StatusRow`, `BigText`, `Title`, `Menu`, `InputField`, `ProgressBar`, `KeyHint`, `Divider` and `FunctionKeys`.

Pylon Duel and its rules were written for this example.
