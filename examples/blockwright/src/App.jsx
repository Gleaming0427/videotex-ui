import { useEffect, useMemo, useState } from 'react';
import { BigText, COLOR_RGB, Divider, FunctionKeys, InputField, KeyHint, Menu, ProgressBar, Screen, StatusRow, Title, toColor } from 'videotex-ui';
import { clear, currentCell, forge, moveCell, newRun, ORDERS, tick, toggle } from './game.js';
import { endPage, forgePage, RULES_PAGES, rulesPage, titlePage } from './pages.js';

const MENU = ['Timed forge', 'Practice', 'How to play'];
/** The clock moves in steps of a quarter of a second. */
const STEP = 0.25;

/**
 * FunctionKeys leaves Home, End and ? to a text field, where they move the caret or type. The fields
 * here hold one digit, so those keys act as Index, Repeat and Guide there too.
 */
const FIELD_SHORTCUTS = { Home: 'index', End: 'repeat', '?': 'guide' };

/**
 * On a touch screen, the forge does not focus its field: the phone keyboard stays closed, and the block
 * buttons under the screen stay in view.
 */
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

const hidden = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

/** The order in words, for screen readers: which blocks are lit in each cell. */
function describe(run) {
  const { w, h, masks, inks } = run.order;
  const cells = masks.flatMap((line, cy) =>
    line.map((mask, cx) => {
      const blocks = [1, 2, 3, 4, 5, 6].filter((k) => mask & (1 << (k - 1)));
      const where = w * h > 1 ? `Cell ${cy * w + cx + 1}, ` : '';
      return `${where}${inks[cy][cx]}: blocks ${blocks.join(', ')}.`;
    }),
  );
  return `Order ${run.index + 1} of ${ORDERS}, ${w * h} cell${w * h > 1 ? 's' : ''} wide ${w} and high ${h}. ${cells.join(' ')}`;
}

const PLACES = ['top left', 'top right', 'middle left', 'middle right', 'bottom left', 'bottom right'];

/**
 * Blocks 1 to 6 of the cell being worked on, as buttons under the screen, for a finger or a mouse. They
 * sit as the blocks do in a cell, and a lit block shows in the ink of the cell.
 */
function BlockPad({ run, onToggle }) {
  const { mask, ink } = currentCell(run);
  return (
    <div
      role="group"
      aria-label={`Blocks of cell ${run.cell + 1}`}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 72px)', gap: 10 }}
    >
      {PLACES.map((place, bit) => {
        const lit = ((mask >> bit) & 1) === 1;
        return (
          <button
            key={place}
            type="button"
            aria-label={`Block ${bit + 1}, ${place}`}
            aria-pressed={lit}
            // The focus stays in the field, so the digit keys still work after a click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onToggle(bit + 1)}
            style={{
              minHeight: 48,
              border: '1px solid #111214',
              borderRadius: 6,
              background: lit ? COLOR_RGB[toColor(ink)] : 'linear-gradient(#3a3b40, #2e2f33)',
              boxShadow: '0 3px 0 #111214',
              color: lit ? '#000' : '#ece8dc',
              font: '600 18px/1 system-ui, -apple-system, "Segoe UI", sans-serif',
              cursor: 'pointer',
              // Quick taps toggle blocks instead of zooming in, and the button shows its own color, not
              // the browser's tap highlight.
              touchAction: 'manipulation',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            {bit + 1}
          </button>
        );
      })}
    </div>
  );
}

const clock = (seconds) => {
  const s = Math.ceil(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function App() {
  // 'title', 'rules', 'forge' or 'end'.
  const [screen, setScreen] = useState('title');
  const [rules, setRules] = useState(0);
  const [run, setRun] = useState(null);
  // Counts the runs, so that each new run is drawn again at 1,200 baud.
  const [runs, setRuns] = useState(0);
  // Repeat draws the screen again, as on a Minitel.
  const [replay, setReplay] = useState(0);
  // The clock waits until the screen has been drawn.
  const [ready, setReady] = useState(false);
  const [choice, setChoice] = useState('');
  const [block, setBlock] = useState('');
  const [message, setMessage] = useState('');

  const background = useMemo(() => {
    if (screen === 'title') return titlePage();
    if (screen === 'rules') return rulesPage(rules);
    if (screen === 'end') return endPage(run);
    return forgePage(run);
  }, [screen, rules, run]);

  const go = (next, page = 0) => {
    setScreen(next);
    setRules(page);
    setChoice('');
    setMessage('');
    setReady(false);
  };

  const start = (mode) => {
    setRun(newRun(mode));
    setRuns((n) => n + 1);
    setBlock('');
    go('forge');
  };

  const open = (index) => {
    if (index === 0) start('timed');
    else if (index === 1) start('practice');
    else if (index === 2) go('rules');
    else setMessage('Type 1, 2 or 3');
  };

  // The clock of the timed forge.
  const timed = screen === 'forge' && ready && run?.mode === 'timed' && !run.over;
  useEffect(() => {
    if (!timed) return;
    const timer = setInterval(() => setRun((r) => tick(r, STEP)), STEP * 1000);
    return () => clearInterval(timer);
  }, [timed]);

  // What the last forge or the clock did, on the service row.
  useEffect(() => {
    const event = run?.event;
    if (!event) return;
    if (event.type === 'forged') setMessage(`Forged: +${event.points}`);
    else if (event.type === 'wrong') setMessage(`${event.count} cell${event.count > 1 ? 's' : ''} to fix`);
    else if (event.type === 'miss') setMessage('Out of time: a miss');
  }, [run?.event]);

  // The end of the run.
  useEffect(() => {
    if (screen === 'forge' && run?.over) {
      setScreen('end');
      setReady(false);
    }
  }, [screen, run?.over]);

  const fieldKeys = (event) => {
    const key = event.key === 'Backspace' && screen === 'forge' ? 'correction' : FIELD_SHORTCUTS[event.key];
    if (!key) return;
    event.preventDefault();
    onKey(key);
  };

  const typeBlock = (value) => {
    const key = value.slice(-1);
    setBlock('');
    if (!key) return;
    if (key >= '1' && key <= '6') setRun((r) => toggle(r, Number(key)));
    else setMessage('Blocks are 1 to 6');
  };

  // The function keys: buttons under the screen, the hints on the screen, or Enter, Backspace,
  // Escape, Home, Page Up, Page Down, ? and End on a keyboard.
  const onKey = (key) => {
    if (key === 'repeat') {
      // The screen is drawn again at 1,200 baud: the clock waits until it is done, as at the start.
      setReady(false);
      return setReplay((n) => n + 1);
    }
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
        if (run && !run.over) go('forge');
        else start('timed');
      } else if (key === 'index') go('title');
    } else if (screen === 'end') {
      if (key === 'send') start(run.mode);
      else if (key === 'index') go('title');
    } else if (key === 'send') setRun((r) => forge(r));
    else if (key === 'correction') setRun((r) => clear(r, false));
    else if (key === 'cancel') setRun((r) => clear(r, true));
    else if (key === 'next') setRun((r) => moveCell(r, 1));
    else if (key === 'back') setRun((r) => moveCell(r, -1));
    else if (key === 'index') go('title');
    else if (key === 'guide') go('rules');
  };

  const right =
    screen === 'forge' ? (run.mode === 'timed' ? clock(run.left) : `${run.index + 1}/${ORDERS}`) : screen === 'rules' ? `${rules + 1}/${RULES_PAGES}` : '';
  const cells = run ? run.order.w * run.order.h : 0;

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <Screen
        page={background}
        revealKey={`${screen}-${rules}-${runs}-${replay}`}
        baud={1200}
        crt
        onRevealEnd={() => setReady(true)}
        aria-label="Blockwright"
      >
        <StatusRow left="BLOCKWRIGHT" message={message} right={right} />

        {screen === 'title' && (
          <>
            <BigText level={1} row={1} col={2} bg="blue">
              {'BLOCK\nWRIGHT'}
            </BigText>
            <Menu row={14} col={2} spacing={2} items={MENU} onSelect={open} aria-label="Menu" />
            <InputField
              row={20}
              col={15}
              size={1}
              type="digits"
              label="Your choice, 1 to 3"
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
              {run && !run.over ? 'resume' : 'play'}
            </KeyHint>
          </>
        )}

        {screen === 'forge' && (
          <>
            <Title level={1} row={3} col={2} size="double-height" bg="blue">
              {`ORDER ${run.index + 1} OF ${ORDERS}`}
            </Title>
            {run.mode === 'timed' && (
              <ProgressBar label="Time left" value={run.left} max={run.order.time} width={20} fg={run.left < 6 ? 'red' : 'green'} row={16} col={2} />
            )}
            <InputField
              row={20}
              col={16}
              size={1}
              type="digits"
              label={`Block 1 to 6 of cell ${run.cell + 1}`}
              value={block}
              onChange={typeBlock}
              // Backspace clears the cell, like Correction; Home, End and ? act as Index, Repeat and Guide.
              onKeyDown={fieldKeys}
              autoFocus={!touch}
            />
            <KeyHint name="send" row={23} col={1} onPress={() => onKey('send')}>
              forge
            </KeyHint>
            <KeyHint name="correction" row={23} col={17} onPress={() => onKey('correction')}>
              clear cell
            </KeyHint>
            {cells > 1 && (
              <KeyHint name="next" row={24} col={17} onPress={() => onKey('next')}>
                next cell
              </KeyHint>
            )}
          </>
        )}

        {screen === 'end' && (
          <>
            <Title level={1} row={3} col={2} size="double-height" bg="blue">
              {run.forged === ORDERS ? 'ALL ORDERS FORGED' : 'THE FORGE IS COLD'}
            </Title>
            <BigText level={2} row={5} col={2} fg="yellow">
              {`${run.score} PTS`}
            </BigText>
            <KeyHint name="send" row={23} col={1} onPress={() => onKey('send')}>
              new run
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
      {/* The block buttons and the function keys, centered under the screen. */}
      <div style={{ display: 'grid', justifyItems: 'center', gap: 16, marginTop: 16 }}>
        {screen === 'forge' && <BlockPad run={run} onToggle={(block) => setRun((r) => toggle(r, block))} />}
        <FunctionKeys shortcuts onKey={onKey} />
      </div>
      <p style={hidden} aria-live="polite">
        {screen === 'forge' ? describe(run) : ''}
      </p>
    </main>
  );
}
