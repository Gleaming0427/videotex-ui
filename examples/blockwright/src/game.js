// The rules of Blockwright. No React and no videotex-ui here: plain functions on plain objects, so the
// rules can be read and tested on their own.
//
// The workshop sends orders: small pieces made of mosaic characters, each cell split into 2 × 3 blocks.
// You rebuild each piece block by block, with the keys 1 to 6 (1 2 / 3 4 / 5 6, as the blocks sit in a
// cell), then forge it. The pieces grow from one cell to six. In the timed forge, an order that runs
// out of time is a miss, and the third miss ends the run; in practice there is no clock.

export const ORDERS = 10;
export const MISSES = 3;

/** Width and height in cells of each order's piece. */
const SIZES = [[1, 1], [1, 1], [2, 1], [2, 1], [2, 1], [3, 1], [2, 2], [2, 2], [3, 2], [3, 2]];
/**
 * Inks for the pieces: the eight colours without black and blue (the background and the grid) and
 * red, which marks the cells to fix.
 */
const INKS = ['yellow', 'cyan', 'green', 'magenta', 'white'];

/** Seconds for an order of `cells` cells in the timed forge. */
export const timeFor = (cells) => 15 + 7 * cells;

/**
 * An order: `masks` and `inks` are rows of cells. A mask has one bit per block: bit 0 top left, 1 top
 * right, 2 middle left, 3 middle right, 4 bottom left, 5 bottom right, so key k toggles bit k - 1.
 * Pieces wider than one cell are mirrored left to right, like a badge; one-cell pieces are not.
 */
export function makeOrder(index, random = Math.random) {
  const [w, h] = SIZES[Math.min(index, SIZES.length - 1)];
  for (;;) {
    const cols = w * 2;
    const rows = h * 3;
    const dots = Array.from({ length: rows }, () => Array(cols).fill(false));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (w > 1 && x >= Math.ceil(cols / 2)) dots[y][x] = dots[y][cols - 1 - x];
        else dots[y][x] = random() < 0.5;
      }
    }
    const masks = Array.from({ length: h }, (_, cy) =>
      Array.from({ length: w }, (_, cx) => {
        let mask = 0;
        for (let b = 0; b < 6; b++) if (dots[cy * 3 + (b >> 1)][cx * 2 + (b & 1)]) mask |= 1 << b;
        return mask;
      }),
    );
    // Every cell has something to forge, and no cell is a plain full block.
    if (masks.flat().some((m) => m === 0 || m === 63)) continue;
    const inks = masks.map((line) => {
      const picked = line.map(() => INKS[Math.floor(random() * INKS.length)]);
      return picked.map((ink, cx) => (w > 1 && cx >= Math.ceil(w / 2) ? picked[w - 1 - cx] : ink));
    });
    return { w, h, masks, inks, time: timeFor(w * h) };
  }
}

const blank = (order) => order.masks.map((line) => line.map(() => 0));

/** A new run. `mode` is 'timed' or 'practice'. */
export function newRun(mode, random = Math.random) {
  const order = makeOrder(0, random);
  return { mode, index: 0, order, work: blank(order), cell: 0, left: order.time, score: 0, forged: 0, misses: 0, wrong: [], over: false, event: null };
}

const cellCount = (run) => run.order.w * run.order.h;
const at = (run, i) => [Math.floor(i / run.order.w), i % run.order.w];

/** The cell being worked on: its blocks as you lit them, and the ink the order asks for. */
export function currentCell(run) {
  const [cy, cx] = at(run, run.cell);
  return { mask: run.work[cy][cx], ink: run.order.inks[cy][cx] };
}

/** Toggles block `block` (1 to 6) of the cell being worked on. */
export function toggle(run, block) {
  if (run.over || !(block >= 1 && block <= 6)) return run;
  const [cy, cx] = at(run, run.cell);
  const work = run.work.map((line) => line.slice());
  work[cy][cx] ^= 1 << (block - 1);
  return { ...run, work, wrong: [], event: null };
}

/** Clears the cell being worked on (Correction), or the whole piece (Cancel). */
export function clear(run, whole) {
  if (run.over) return run;
  const [cy, cx] = at(run, run.cell);
  const work = whole ? blank(run.order) : run.work.map((line, y) => line.map((m, x) => (y === cy && x === cx ? 0 : m)));
  return { ...run, work, wrong: [], event: null };
}

/** Moves to the next (1) or previous (-1) cell of the piece, in reading order, wrapping round. */
export function moveCell(run, step) {
  const n = cellCount(run);
  return { ...run, cell: (run.cell + step + n) % n, event: null };
}

function nextOrder(run, random, event) {
  const index = run.index + 1;
  if (index >= ORDERS || run.misses >= MISSES) return { ...run, over: true, event };
  const order = makeOrder(index, random);
  return { ...run, index, order, work: blank(order), cell: 0, left: order.time, wrong: [], event };
}

/**
 * Forges the piece (Send). If every cell matches the order, it scores 10 points a cell, plus the
 * seconds left in the timed forge, and the next order comes. Otherwise `wrong` lists the cells to fix.
 */
export function forge(run, random = Math.random) {
  if (run.over) return run;
  const wrong = [];
  run.order.masks.forEach((line, cy) =>
    line.forEach((mask, cx) => {
      if (run.work[cy][cx] !== mask) wrong.push(cy * run.order.w + cx);
    }),
  );
  if (wrong.length) return { ...run, wrong, event: { type: 'wrong', count: wrong.length } };
  const points = 10 * cellCount(run) + (run.mode === 'timed' ? Math.ceil(run.left) : 0);
  return nextOrder({ ...run, score: run.score + points, forged: run.forged + 1 }, random, { type: 'forged', points });
}

/** Lets `seconds` go by in the timed forge. An order out of time is a miss. */
export function tick(run, seconds, random = Math.random) {
  if (run.over || run.mode !== 'timed') return run;
  const left = run.left - seconds;
  if (left > 0) return { ...run, left };
  return nextOrder({ ...run, left: 0, misses: run.misses + 1 }, random, { type: 'miss' });
}
