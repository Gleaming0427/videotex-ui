// The backgrounds of the screens, drawn the way a Videotex server writes a page. The components
// (titles, menu, input, bars, key hints) go over them in App.jsx.
import { PageBuilder } from 'videotex-ui';
import { MISSES, ORDERS } from './game.js';

const FULL = 0b111111;
/** An unlit block in the magnified views: a short dash on the middle row of a cell. */
const DASH = 0b001100;

/**
 * A piece magnified: each block of each mosaic cell becomes 2 cells across and 1 row down, so a mosaic
 * cell takes 4 × 3 cells. Lit blocks are full cells in the ink; unlit ones are dashes in `grid`, or in
 * `highlight(index)` for the cells to point at (the cell being worked on, the cells to fix), on `bg`.
 */
function magnified(b, row, col, masks, inks, { grid = 'blue', bg = 'black', highlight = () => null } = {}) {
  const w = masks[0].length;
  masks.forEach((line, cy) =>
    line.forEach((mask, cx) => {
      const dash = highlight(cy * w + cx) ?? grid;
      for (let bit = 0; bit < 6; bit++) {
        const lit = (mask >> bit) & 1;
        b.moveTo(row + cy * 3 + (bit >> 1), col + cx * 4 + (bit & 1) * 2).mosaic([lit ? FULL : DASH, lit ? FULL : DASH], {
          fg: lit ? inks[cy][cx] : dash,
          bg,
        });
      }
    }),
  );
}

/** A piece at its real size: one mosaic character per cell. */
function actual(b, row, col, masks, inks) {
  masks.forEach((line, cy) => line.forEach((mask, cx) => b.moveTo(row + cy, col + cx).mosaic(mask, { fg: inks[cy][cx] })));
}

// Title.
//
//  1-9   blue band with BLOCK / WRIGHT in BigText (App.jsx), and a magnified sample cell at column 30
// 11-12  what the game is
// 14-18  the menu (Menu)
// 20     Your choice: [ ] then Send
export function titlePage() {
  const b = new PageBuilder().fill(1, 0, 9, 40, { bg: 'blue' });
  // A sample cell, magnified, with the real character under it: blocks 1, 4, 5 and 6.
  const sample = [[0b111001]];
  magnified(b, 2, 30, sample, [['yellow']], { grid: 'cyan', bg: 'blue' });
  b.moveTo(6, 31).print('=', { fg: 'white', bg: 'blue' });
  b.moveTo(6, 33).mosaic(sample[0][0], { fg: 'yellow', bg: 'blue' });
  b.moveTo(11, 2).print('Forge mosaic characters to order,\nblock by block, before time runs out.', { fg: 'cyan' });
  b.moveTo(20, 2).print('Your choice:');
  b.moveTo(20, 17).print('then ').print(' Send ', { inverse: true, fg: 'green' });
  return b.build();
}

const RULES = [
  [
    'The workshop sends orders: small',
    'pieces made of mosaic characters.',
    '',
    'Each character is a cell of 2 x 3',
    'blocks. Rebuild the order in your',
    'work, cell by cell, then Send to',
    'forge it.',
    '',
    'Pieces grow from one cell to six.',
    'In the timed forge an order that runs',
    'out of time is a miss; the third miss',
    'ends the run. Practice has no clock.',
  ],
  [
    'Type 1 to 6 to light or put out a',
    'block of the cell you are working on:',
    '',
    '',
    '',
    '',
    '',
    'Next and Back move to another cell.',
    'Correction clears the cell, Cancel',
    'the whole piece.',
    '',
    'An order scores 10 points a cell, and',
    'in the timed forge 1 more per second',
    'left.',
  ],
];
export const RULES_PAGES = RULES.length;

// Rules: a blue band for the title (Title, in App.jsx), then the text from row 5. The second page shows
// which key lights which block, on a magnified cell.
export function rulesPage(index) {
  const b = new PageBuilder().fill(1, 0, 3, 40, { bg: 'blue' }).moveTo(5, 1).print(RULES[index].join('\n'), { fg: 'white' });
  if (index === 1) {
    for (let bit = 0; bit < 6; bit++) {
      b.moveTo(8 + (bit >> 1), 4 + (bit & 1) * 3).print(` ${bit + 1} `, { inverse: true, fg: 'yellow' });
    }
    b.moveTo(9, 13).print('as the blocks sit', { fg: 'cyan' }).moveTo(10, 13).print('in a cell', { fg: 'cyan' });
  }
  return b.build();
}

// The forge.
//
//  1-3   blue band: ORDER n OF 10 (Title, in App.jsx)
//  5     ORDER and YOUR WORK
//  6-11  the order and your work, magnified: 4 × 3 cells per mosaic cell, up to 3 × 2 of them
// 13-14  both at their real size
// 16-17  Time (ProgressBar, in App.jsx), score, misses
// 19     Cell n of N, and the keys 1 to 6 as they sit in a cell
// 20     Block 1 to 6: [ ]
export function forgePage(run) {
  const b = new PageBuilder().fill(1, 0, 3, 40, { bg: 'blue' });
  const { order, work } = run;
  b.moveTo(5, 2).print('ORDER', { fg: 'yellow' });
  b.moveTo(5, 22).print('YOUR WORK', { fg: 'white' });
  magnified(b, 6, 2, order.masks, order.inks);
  magnified(b, 6, 22, work, order.inks, {
    // A cell to fix shows in red even when it is the one being worked on: one-cell orders need it.
    highlight: (i) => (run.wrong.includes(i) ? 'red' : i === run.cell ? 'cyan' : null),
  });
  b.moveTo(13, 2).print('actual size', { fg: 'cyan' });
  actual(b, 13, 14, order.masks, order.inks);
  actual(b, 13, 22, work, order.inks);

  if (run.mode === 'practice') b.moveTo(16, 2).print('Practice: no clock', { fg: 'green' });
  b.moveTo(16, 28).print('Score', { fg: 'cyan' }).moveTo(16, 34).print(String(run.score).padStart(4), { fg: 'white' });
  if (run.mode === 'timed') {
    b.moveTo(17, 28).print('Misses', { fg: 'cyan' }).moveTo(17, 37).print(`${run.misses}/${MISSES}`, { fg: run.misses ? 'red' : 'white' });
  }
  const cells = order.w * order.h;
  b.moveTo(19, 2).print(cells > 1 ? `Cell ${run.cell + 1} of ${cells}` : 'One cell', { fg: 'cyan' });
  b.moveTo(20, 2).print('Block 1 to 6:');
  // The keys as the blocks sit in a cell.
  for (let bit = 0; bit < 6; bit++) b.moveTo(18 + (bit >> 1), 31 + (bit & 1) * 3).print(String(bit + 1), { fg: 'yellow' });
  return b.build();
}

// The end of a run: the result in big letters (BigText, in App.jsx) and the count.
export function endPage(run) {
  return new PageBuilder()
    .fill(1, 0, 3, 40, { bg: 'blue' })
    .moveTo(11, 2)
    .print(`Orders forged: ${run.forged} of ${ORDERS}`, { fg: 'white' })
    .moveTo(12, 2)
    .print(run.mode === 'timed' ? `Misses: ${run.misses}` : 'Practice: no clock', { fg: 'cyan' })
    .build();
}
