import { BigText, type ColorInput } from '../src';
import { exampleSource, exampleStackBlitz } from './links';

interface Game {
  readonly name: string;
  /** The folder in examples/ and the page of the demo site, play/<folder>/. */
  readonly folder: string;
  /** A word in big mosaic letters on the card. */
  readonly word: string;
  readonly fg: ColorInput;
  readonly description: string;
}

/** The games of examples/, built into the demo site with the library of this repository. */
export const GAMES: readonly Game[] = [
  {
    name: 'Pylon Duel',
    folder: 'pylon-duel',
    word: 'PYLON',
    fg: 'yellow',
    description:
      'A duel of sealed bids against the computer: type how much charge you put on each of seven pylons, then Send. The higher bid powers the pylon.',
  },
  {
    name: 'Blockwright',
    folder: 'blockwright',
    word: 'BLOCK',
    fg: 'cyan',
    description:
      'Forge mosaic characters to order, block by block: the keys 1 to 6 light the six blocks of a cell. Against the clock, or in practice.',
  },
];

export function Games() {
  return (
    <section className="demo-games" aria-labelledby="games-heading">
      <h2 id="games-heading">Games</h2>
      <p className="demo-note">
        Two small games made with the components and the function keys, playable with a keyboard, a mouse or a
        touch screen. Each one is an example in the repository, to read, copy or open on StackBlitz.
      </p>
      <div className="demo-gallery-grid">
        {GAMES.map((game) => (
          <article className="demo-card" key={game.folder}>
            <h3>
              <a href={`play/${game.folder}/`}>{game.name}</a>
            </h3>
            <div className="demo-card-body" aria-hidden="true">
              <BigText scale={2} fg={game.fg}>
                {game.word}
              </BigText>
            </div>
            <p className="demo-note">{game.description}</p>
            <div className="demo-row demo-game-links">
              <a className="demo-play" href={`play/${game.folder}/`}>
                Play {game.name}
              </a>
              <a href={exampleSource(game.folder)}>Source</a>
              <a href={exampleStackBlitz(game.folder)}>StackBlitz</a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
