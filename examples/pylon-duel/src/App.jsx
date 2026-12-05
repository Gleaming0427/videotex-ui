import { useMemo, useState } from 'react';
import { BigText, Divider, FunctionKeys, InputField, KeyHint, Menu, ProgressBar, Screen, StatusRow, Title } from 'videotex-ui';
import { isOver, newGame, operatorBid, play, PYLONS, START_CHARGE, winner } from './game.js';
import { gamePage, RULES_PAGES, rulesPage, titlePage } from './pages.js';

const MENU = ['Play', 'How to play'];

/**
 * FunctionKeys leaves Home, End and ? to a text field, where they move the caret or type. The fields
 * here hold digits only, so those keys act as Index, Repeat and Guide there too.
 */
const FIELD_SHORTCUTS = { Home: 'index', End: 'repeat', '?': 'guide' };

const RESULTS = {
  player: { text: 'YOU WIN', fg: 'yellow' },
  operator: { text: 'YOU LOSE', fg: 'magenta' },
  draw: { text: 'DRAW', fg: 'white' },
};

export function App() {
  // 'title', 'rules' or 'game'.
  const [screen, setScreen] = useState('title');
  const [rules, setRules] = useState(0);
  const [game, setGame] = useState(() => newGame());
  // A game has been started from the menu (the one above is only drawn in advance).
  const [playing, setPlaying] = useState(false);
  // Counts the games, so that each new game is drawn again at 1,200 baud.
  const [games, setGames] = useState(0);
  // Repeat draws the screen again, as on a Minitel.
  const [replay, setReplay] = useState(0);
  const [choice, setChoice] = useState('');
  const [bid, setBid] = useState('');
  const [message, setMessage] = useState('');

  const background = useMemo(() => {
    if (screen === 'title') return titlePage();
    if (screen === 'rules') return rulesPage(rules);
    return gamePage(game);
  }, [screen, rules, game]);

  // A game is in progress, even before the first bid: the rules then offer to go back to it.
  const inGame = playing && !isOver(game);

  const go = (next, page = 0) => {
    setScreen(next);
    setRules(page);
    setChoice('');
    setMessage('');
  };

  const startGame = () => {
    setGame(newGame());
    setPlaying(true);
    setGames((n) => n + 1);
    setBid('');
    go('game');
  };

  const open = (index) => {
    if (index === 0) startGame();
    else if (index === 1) go('rules');
    else setMessage('Type 1 or 2');
  };

  const sendBid = () => {
    if (bid === '') return setMessage('Type your bid first');
    const amount = Number(bid);
    if (amount > game.charge.player) {
      setBid('');
      return setMessage(`You have ${game.charge.player} left`);
    }
    const next = play(game, amount, operatorBid(game));
    const { owner, value, link } = next.last;
    setGame(next);
    setBid('');
    setMessage(owner === 'dark' ? 'A tie: dark' : owner === 'player' ? `Yours: +${value + (link ? 1 : 0)}` : 'Operator takes it');
  };

  // The function keys: buttons under the screen, the hints on the screen, or Enter, Backspace,
  // Escape, Home, Page Up, Page Down, ? and End on a keyboard.
  const onKey = (key) => {
    if (key === 'repeat') return setReplay((n) => n + 1);
    if (screen === 'title') {
      if (key === 'send') open(Number(choice || 0) - 1);
      else if (key === 'guide') go('rules');
      else if (key === 'correction' || key === 'cancel') setChoice('');
    } else if (screen === 'rules') {
      if (key === 'next') {
        if (rules < RULES_PAGES - 1) go('rules', rules + 1);
        else setMessage('Last page');
      } else if (key === 'back') {
        if (rules > 0) go('rules', rules - 1);
        else setMessage('First page');
      } else if (key === 'send') {
        if (inGame) go('game');
        else startGame();
      } else if (key === 'index') go('title');
    } else if (key === 'send') {
      if (isOver(game)) startGame();
      else sendBid();
    } else if (key === 'correction') setBid((value) => value.slice(0, -1));
    else if (key === 'cancel') setBid('');
    else if (key === 'index') go('title');
    else if (key === 'guide') go('rules');
  };

  const fieldKeys = (event) => {
    const key = FIELD_SHORTCUTS[event.key];
    if (!key) return;
    event.preventDefault();
    onKey(key);
  };

  const right =
    screen === 'game' ? `${Math.min(game.round + 1, PYLONS)}/${PYLONS}` : screen === 'rules' ? `${rules + 1}/${RULES_PAGES}` : '';
  const result = isOver(game) ? RESULTS[winner(game)] : null;

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <Screen page={background} revealKey={`${screen}-${rules}-${games}-${replay}`} baud={1200} crt aria-label="Pylon Duel">
        <StatusRow left="PYLON DUEL" message={message} right={right} />

        {screen === 'title' && (
          <>
            <BigText level={1} row={1} col={2} bg="blue">
              {'PYLON\nDUEL'}
            </BigText>
            <Menu row={14} col={2} spacing={2} items={MENU} onSelect={open} aria-label="Menu" />
            <InputField
              row={20}
              col={15}
              size={1}
              type="digits"
              label="Your choice, 1 or 2"
              value={choice}
              onChange={setChoice}
              onKeyDown={fieldKeys}
              autoFocus
            />
            <KeyHint name="send" row={23} col={1} onPress={() => onKey('send')}>
              open
            </KeyHint>
            <KeyHint name="guide" row={23} col={14} onPress={() => onKey('guide')}>
              how to play
            </KeyHint>
          </>
        )}

        {screen === 'rules' && (
          <>
            <Title level={1} row={3} col={2} size="double-height" bg="blue">
              HOW TO PLAY
            </Title>
            {rules < RULES_PAGES - 1 ? (
              <KeyHint name="next" row={23} col={1} onPress={() => onKey('next')}>
                next page
              </KeyHint>
            ) : (
              <KeyHint name="back" row={23} col={1} onPress={() => onKey('back')}>
                previous page
              </KeyHint>
            )}
            <KeyHint name="send" row={23} col={22} onPress={() => onKey('send')}>
              {inGame ? 'resume' : 'play'}
            </KeyHint>
          </>
        )}

        {screen === 'game' && (
          <>
            <ProgressBar label="Your charge" value={game.charge.player} max={START_CHARGE} width={14} fg="yellow" row={11} col={11} />
            <ProgressBar
              label="Operator's charge"
              value={game.charge.operator}
              max={START_CHARGE}
              width={14}
              fg="magenta"
              row={13}
              col={11}
            />
            {result ? (
              <>
                <BigText level={2} row={15} col={2} fg={result.fg}>
                  {result.text}
                </BigText>
                <KeyHint name="send" row={23} col={1} onPress={() => onKey('send')}>
                  play again
                </KeyHint>
              </>
            ) : (
              <>
                <InputField
                  row={20}
                  col={22}
                  size={2}
                  type="digits"
                  label={`Your bid, 0 to ${game.charge.player}`}
                  value={bid}
                  onChange={setBid}
                  onKeyDown={fieldKeys}
                  autoFocus
                />
                <KeyHint name="send" row={23} col={1} onPress={() => onKey('send')}>
                  power it
                </KeyHint>
                <KeyHint name="correction" row={23} col={17} onPress={() => onKey('correction')}>
                  erase
                </KeyHint>
              </>
            )}
            <KeyHint name="guide" row={24} col={17} onPress={() => onKey('guide')}>
              rules
            </KeyHint>
          </>
        )}

        {screen !== 'title' && (
          <KeyHint name="index" row={24} col={1} onPress={() => onKey('index')}>
            menu
          </KeyHint>
        )}
        <Divider row={22} />
      </Screen>
      {/* The function keys, centered under the screen. */}
      <div style={{ display: 'grid', justifyItems: 'center', marginTop: 16 }}>
        <FunctionKeys shortcuts onKey={onKey} />
      </div>
    </main>
  );
}
