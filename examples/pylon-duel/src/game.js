// The rules of Pylon Duel and the Operator's way of playing. No React and no videotex-ui here: plain
// functions on plain objects, so the rules can be read and tested on their own.
//
// A telegraph line crosses the country on seven pylons, each worth 1 to 5 points. You and the Operator
// each start with 20 units of charge. The pylons come up one at a time, from left to right. Both
// players bid charge on the pylon in secret; the higher bid powers it and scores its value, and only
// the winner pays. On a tie the pylon stays dark and both players pay. Two neighbouring pylons powered
// by the same player make a link, worth 1 more point. After the seventh pylon, the higher score wins;
// on equal scores, the player with more charge left wins.

export const PYLONS = 7;
export const START_CHARGE = 20;
export const LINK_POINTS = 1;

/** A new game. `random` returns a number from 0 to 1, like Math.random. */
export function newGame(random = Math.random) {
  return {
    values: Array.from({ length: PYLONS }, () => 1 + Math.floor(random() * 5)),
    // 'player', 'operator', 'dark' (a tie), or null while the pylon has not been played.
    owners: Array(PYLONS).fill(null),
    charge: { player: START_CHARGE, operator: START_CHARGE },
    // The pylon in play, 0 to 6; PYLONS when the game is over.
    round: 0,
    // What happened on the last pylon played, for the screen.
    last: null,
  };
}

export function isOver(game) {
  return game.round >= PYLONS;
}

/** Points: the values of the pylons a player powered, plus one per link between two of them. */
export function score(game, who) {
  let points = 0;
  game.owners.forEach((owner, i) => {
    if (owner !== who) return;
    points += game.values[i];
    if (i > 0 && game.owners[i - 1] === who) points += LINK_POINTS;
  });
  return points;
}

/** 'player', 'operator' or 'draw', once the game is over. */
export function winner(game) {
  const player = score(game, 'player');
  const operator = score(game, 'operator');
  if (player !== operator) return player > operator ? 'player' : 'operator';
  if (game.charge.player !== game.charge.operator) return game.charge.player > game.charge.operator ? 'player' : 'operator';
  return 'draw';
}

/**
 * How much the Operator bids on the pylon in play. It knows the values of all the pylons and how much
 * charge you have left, as you know its charge; it does not know your bid.
 */
export function operatorBid(game, random = Math.random) {
  const i = game.round;
  const mine = game.charge.operator;
  const yours = game.charge.player;
  if (mine === 0) return 0;

  // What this pylon is worth to the Operator: its value, a link it would make or deny, and the
  // chance of a link with the next pylon.
  const linkWorth = (index) => {
    if (index <= 0) return 0;
    if (game.owners[index - 1] === 'operator') return LINK_POINTS;
    if (game.owners[index - 1] === 'player') return LINK_POINTS / 2;
    return 0;
  };
  const worth = game.values[i] + linkWorth(i) + (i < PYLONS - 1 ? 0.5 : 0);
  let ahead = 0;
  for (let k = i; k < PYLONS; k++) ahead += game.values[k] + 0.5;

  // The last pylon: bid just enough to beat everything you can bid, if it can.
  if (i === PYLONS - 1) return Math.min(mine, yours + 1);

  // Otherwise a share of its charge in proportion to the worth, give or take 30 %.
  let bid = Math.round(((mine * worth) / ahead) * (0.7 + random() * 0.6));
  // A cheap pylon is sometimes left to you, to save charge for later.
  if (game.values[i] === 1 && random() < 0.4) bid = 0;
  // No point bidding more than one above what you have.
  return Math.max(0, Math.min(bid, mine, yours + 1));
}

/**
 * Plays the pylon in play with both bids and returns the next state. A bid above a player's charge is
 * an error: the screen checks it first.
 */
export function play(game, playerBid, opponentBid) {
  if (isOver(game)) throw new Error('The game is over.');
  for (const [who, bid] of [['player', playerBid], ['operator', opponentBid]]) {
    if (!Number.isInteger(bid) || bid < 0 || bid > game.charge[who]) {
      throw new RangeError(`Bid ${bid} for ${who} is not between 0 and ${game.charge[who]}.`);
    }
  }
  const i = game.round;
  const owner = playerBid === opponentBid ? 'dark' : playerBid > opponentBid ? 'player' : 'operator';
  const owners = game.owners.slice();
  owners[i] = owner;
  const charge = { ...game.charge };
  if (owner === 'dark' || owner === 'player') charge.player -= playerBid;
  if (owner === 'dark' || owner === 'operator') charge.operator -= opponentBid;
  const link = owner !== 'dark' && i > 0 && owners[i - 1] === owner;
  return {
    ...game,
    owners,
    charge,
    round: i + 1,
    last: { pylon: i, value: game.values[i], playerBid, operatorBid: opponentBid, owner, link },
  };
}
