import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  decodeVideotex,
  DEFAULT_SHORTCUTS,
  FUNCTION_KEY_LABELS,
  FUNCTION_KEYS,
  FunctionKeys,
  MINITEL_BAUD,
  Screen,
  type Page,
  type PaletteName,
} from '../src';
import { MosaicConverter, type Picture } from './MosaicConverter';
import { buildPage, INITIAL_STATE, reduce, type DemoAction } from './pages';
import { Service } from './Service';
import { playKey } from './sound';
import { TwoModes } from './TwoModes';

const KEY_NAMES: Readonly<Record<string, string>> = {
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  Escape: 'Esc',
};

function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select') !== null);
}

export function App() {
  const [state, update] = useReducer(reduce, INITIAL_STATE);
  const [sound, setSound] = useState(false);
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  });
  // Every key and every typed digit beeps when the sound is on.
  const dispatch = useCallback((action: DemoAction) => {
    if (soundRef.current && (action.type === 'key' || action.type === 'input' || action.type === 'draft' || action.type === 'open')) {
      playKey();
    }
    update(action);
  }, []);
  const page = useMemo(() => buildPage(state.page), [state.page]);
  const [palette, setPalette] = useState<PaletteName>('color');
  const [renderer, setRenderer] = useState<'dom' | 'canvas'>('dom');
  const [crt, setCrt] = useState(true);
  const [slow, setSlow] = useState(true);
  const [layout, setLayout] = useState<'faithful' | 'compact'>('faithful');
  const [labels, setLabels] = useState<'en' | 'fr'>('en');
  const [shown, setShown] = useState<Picture | null>(null);
  // A .vdt file opened by the visitor replaces the service on the screen until a function key is pressed.
  const [imported, setImported] = useState<{ readonly id: number; readonly name: string; readonly page: Page } | null>(null);
  const imports = useRef(0);
  const revealKey = imported ? `vdt:${imported.id}` : `${state.page}:${state.replay}`;
  const [displayed, setDisplayed] = useState<string | null>(null);

  // The message of the messages page is "sent" in steps of 10 %, one every 150 ms.
  useEffect(() => {
    if (!state.sending) return;
    const timer = setInterval(() => update({ type: 'progress' }), 150);
    return () => clearInterval(timer);
  }, [state.sending]);

  // A digit typed outside any field goes to the input field of the home page.
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || isEditable(event.target)) return;
      if (/^[0-9]$/.test(event.key)) dispatch({ type: 'input', value: event.key });
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [dispatch]);

  return (
    <main className="demo">
      <header className="demo-header">
        <h1>videotex-ui</h1>
        <p>React UI kit inspired by French Videotex: 40 × 25 grid, mosaic graphics, 8 colors.</p>
        <p>
          <a href="#converter-heading">Turn your own picture into mosaic characters</a>, then see it on the screen.
        </p>
      </header>

      <div className="demo-terminal">
        <Screen
          page={imported?.page ?? page}
          revealKey={revealKey}
          palette={palette}
          crt={crt}
          renderer={renderer}
          baud={slow ? MINITEL_BAUD : false}
          onRevealEnd={() => setDisplayed(revealKey)}
          aria-label={imported ? `Videotex file ${imported.name}` : 'Fictional Videotex service'}
        >
          {!imported && <Service state={state} dispatch={dispatch} shown={shown} labels={labels} />}
        </Screen>
        <FunctionKeys
          shortcuts
          layout={layout}
          labels={labels}
          onKey={(key) => {
            setImported(null);
            dispatch({ type: 'key', key });
          }}
        />
      </div>

      <ul className="demo-shortcuts" aria-label="Keyboard shortcuts">
        <li>
          <kbd>1</kbd>–<kbd>5</kbd> menu choice
        </li>
        {FUNCTION_KEYS.map((key) => (
          <li key={key}>
            <kbd>{KEY_NAMES[DEFAULT_SHORTCUTS[key]] ?? DEFAULT_SHORTCUTS[key]}</kbd> {FUNCTION_KEY_LABELS.en[key]}
          </li>
        ))}
      </ul>

      <div className="demo-controls" role="group" aria-label="Demo settings">
        <button type="button" onClick={() => setPalette((p) => (p === 'color' ? 'monochrome' : 'color'))}>
          Palette: {palette}
        </button>
        <button type="button" onClick={() => setRenderer((r) => (r === 'dom' ? 'canvas' : 'dom'))}>
          Renderer: {renderer === 'dom' ? 'DOM' : 'canvas'}
        </button>
        <button type="button" onClick={() => setLayout((l) => (l === 'faithful' ? 'compact' : 'faithful'))}>
          Keys: {layout}
        </button>
        <button type="button" onClick={() => setLabels((l) => (l === 'en' ? 'fr' : 'en'))}>
          Key labels: {labels === 'en' ? 'English' : 'original French'}
        </button>
        <label>
          <input type="checkbox" checked={crt} onChange={(e) => setCrt(e.target.checked)} /> CRT effect
        </label>
        <label>
          <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Display at 1,200 baud
        </label>
        <label>
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound
        </label>
        <label>
          Open a .vdt file:{' '}
          <input
            type="file"
            accept=".vdt"
            onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              const page = decodeVideotex(new Uint8Array(await file.arrayBuffer()));
              imports.current += 1;
              setImported({ id: imports.current, name: file.name, page });
              input.value = '';
            }}
          />
        </label>
        {imported && (
          <button type="button" onClick={() => setImported(null)}>
            Back to the service
          </button>
        )}
        <span className="demo-status" role="status">
          {slow && displayed === revealKey ? 'Page displayed.' : ''}
        </span>
      </div>

      <MosaicConverter
        shownUrl={shown?.url ?? null}
        onShow={(picture) => {
          setShown(picture);
          dispatch({ type: 'picture' });
          document.querySelector('.demo-terminal')?.scrollIntoView();
        }}
      />

      <TwoModes palette={palette} crt={crt} baud={slow ? MINITEL_BAUD : false} sound={sound} />
    </main>
  );
}
