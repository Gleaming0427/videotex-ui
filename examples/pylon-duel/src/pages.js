// The backgrounds of the screens, drawn the way a Videotex server writes a page. The components
// (titles, menu, input, key hints) go over them in App.jsx.
import { bitmapToMasks, PageBuilder } from 'videotex-ui';
import { PYLONS, score } from './game.js';

// A lattice pylon in sixels: 6 across and 12 down, so 3 cells by 4 rows. The cross-arm is on the
// middle sixel row of the first cell, where the wires meet it; the legs spread towards the ground.
const PYLON = [
  '..##..',
  '######',
  '..##..',
  '.####.',
  '.#..#.',
  '..##..',
  '.#..#.',
  '.####.',
  '.#..#.',
  '#....#',
  '#....#',
  '#....#',
];

/** The same pylon at twice the size, for the title: 6 cells by 8 rows. */
const BIG_PYLON = PYLON.flatMap((line) => {
  const wide = [...line].map((dot) => dot + dot).join('');
  return [wide, wide];
});

/** The middle sixel row of a cell: a wire. */
const WIRE = 0b001100;

const COLORS = { player: 'yellow', operator: 'magenta', dark: 'blue' };
const TAGS = { player: 'YOU', operator: 'OPR', dark: ' - ' };

/** Left column of pylon i: 7 pylons of 3 cells, 2 cells of wire between them, from column 2. */
export const pylonCol = (i) => 2 + i * 5;

// Title: a blue band with the name in big letters (BigText, in App.jsx) and a big pylon on the right.
//
//  1-9   blue band; PYLON / DUEL in BigText on the left, a pylon at columns 30-35
// 11-12  what the game is, in cyan
// 14-16  the menu (Menu)
// 20     Your choice: [ ] then Send
export function titlePage() {
  const b = new PageBuilder().fill(1, 0, 9, 40, { bg: 'blue' });
  b.moveTo(1, 30).mosaicBlock(bitmapToMasks(BIG_PYLON), { fg: 'white', bg: 'blue' });
  // Wires from the cross-arm to both edges: the cross-arm is on sixel row 2, the bottom row of cell row 1.
  b.moveTo(1, 24).mosaic(Array(6).fill(0b110000), { fg: 'white', bg: 'blue' });
  b.moveTo(1, 36).mosaic(Array(4).fill(0b110000), { fg: 'white', bg: 'blue' });
  b.moveTo(11, 2).print('Sealed bids for seven pylons,\nagainst the Operator.', { fg: 'cyan' });
  b.moveTo(20, 2).print('Your choice:');
  b.moveTo(20, 17).print('then ').print(' Send ', { inverse: true, fg: 'green' });
  return b.build();
}

const RULES = [
  [
    'A telegraph line crosses the country',
    'on seven pylons, each worth 1 to 5',
    'points. You and the Operator each have',
    '20 units of charge.',
    '',
    'The pylons come up one at a time, from',
    'left to right. Type how much charge',
    'you put on the pylon in play, then',
    'Send. The Operator has already chosen,',
    'in secret.',
  ],
  [
    'The higher bid powers the pylon and',
    'scores its points. Only the winner',
    'pays its bid.',
    '',
    'On a tie, the pylon stays dark and',
    'both players pay.',
    '',
    'Two pylons side by side powered by the',
    'same player make a link: 1 more point.',
    '',
    'After the seventh pylon, the higher',
    'score wins. On equal scores, the one',
    'with more charge left wins.',
  ],
];
export const RULES_PAGES = RULES.length;

// Rules: a blue band for the title (Title, in App.jsx), then the text from row 5.
export function rulesPage(index) {
  return new PageBuilder()
    .fill(1, 0, 3, 40, { bg: 'blue' })
    .moveTo(5, 1)
    .print(RULES[index].join('\n'), { fg: 'white' })
    .build();
}

// The game.
//
//  2     the value of each pylon, above it
//  3-6   seven pylons and the wires between them, in the color of whoever powered them
//  7     YOU, OPR or - under each pylon played; ? blinks under the pylon in play
// 11,13  name, charge bar (ProgressBar, in App.jsx), charge left and score of each player
// 15-16  what happened on the last pylon
// 18-20  the pylon in play and Your bid: [  ] then Send; at the end, the final score on row 20
export function gamePage(game) {
  const b = new PageBuilder();
  for (let i = 0; i < PYLONS; i++) {
    const col = pylonCol(i);
    const owner = game.owners[i];
    const inPlay = i === game.round;
    const fg = owner ? COLORS[owner] : inPlay ? 'cyan' : 'white';
    b.moveTo(2, col + 1).print(String(game.values[i]), { fg: inPlay ? 'cyan' : 'white' });
    b.moveTo(3, col).mosaicBlock(bitmapToMasks(PYLON), { fg, blink: inPlay });
    if (owner) b.moveTo(7, col).print(TAGS[owner], { fg: COLORS[owner] });
    else if (inPlay) b.moveTo(7, col + 1).print('?', { fg: 'cyan', blink: true });
    // The wire to the next pylon: in a player's color when it links two of their pylons.
    if (i < PYLONS - 1) {
      const linked = owner && owner !== 'dark' && game.owners[i + 1] === owner;
      b.moveTo(3, col + 3).mosaic([WIRE, WIRE], { fg: linked ? COLORS[owner] : 'blue' });
    }
  }
  // The line goes on past both ends.
  b.moveTo(3, 0).mosaic([WIRE, WIRE], { fg: 'blue' });
  b.moveTo(3, 35).mosaic([WIRE, WIRE, WIRE, WIRE, WIRE], { fg: 'blue' });

  b.moveTo(11, 2).print('YOU', { fg: 'yellow' });
  b.moveTo(13, 2).print('OPERATOR', { fg: 'magenta' });
  for (const [row, who] of [[11, 'player'], [13, 'operator']]) {
    b.moveTo(row, 26).print(String(game.charge[who]).padStart(2) + ' left', { fg: 'white' });
    b.moveTo(row, 34).print(String(score(game, who)).padStart(2) + ' pts', { fg: who === 'player' ? 'yellow' : 'magenta' });
  }

  const last = game.last;
  if (last && game.round < PYLONS) {
    const head = `Pylon ${last.pylon + 1}: you ${last.playerBid}, Operator ${last.operatorBid}.`;
    const tail =
      last.owner === 'dark'
        ? 'A tie: it stays dark, both pay.'
        : `${last.owner === 'player' ? 'Yours' : "The Operator's"}: +${last.value}` + (last.link ? ', and a link: +1.' : '.');
    b.moveTo(15, 2).print(head, { fg: 'cyan' }).moveTo(16, 2).print(tail, { fg: last.owner === 'player' ? 'yellow' : last.owner === 'operator' ? 'magenta' : 'white' });
  }
  if (game.round >= PYLONS) {
    // The result is in big letters on rows 15 to 18 (BigText, in App.jsx).
    const player = score(game, 'player');
    const operator = score(game, 'operator');
    b.moveTo(20, 2).print(`Final score: you ${player}, Operator ${operator}.`, { fg: 'white' });
    if (player === operator) b.moveTo(21, 2).print('Equal points: more charge left wins.', { fg: 'cyan' });
  } else {
    const value = game.values[game.round];
    b.moveTo(18, 2).print(`Pylon ${game.round + 1} of 7 is worth ${value} point${value > 1 ? 's' : ''}.`, { fg: 'white' });
    b.moveTo(20, 2).print(`Your bid, 0 to ${game.charge.player}:`);
    b.moveTo(20, 26).print('then ').print(' Send ', { inverse: true, fg: 'green' });
  }
  return b.build();
}
