import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  decodeVideotex,
  DEFAULT_SHORTCUTS,
  FUNCTION_KEY_LABELS,
  FUNCTION_KEYS,
  FunctionKeys,
  MINITEL_BAUD,
  Screen,
  useVideotexSocket,
  type Page,
  type PaletteName,
} from '../src';
import { Camera } from './Camera';
import { Gallery } from './Gallery';
import { Games } from './Games';
import { GetStarted } from './GetStarted';
import { CopyButton } from './CopyButton';
import { GitHubStars } from './GitHubStars';
import { CHANGELOG, DOCS, INSTALL, LEGAL, NPM, REPOSITORY, SERVICE_EXAMPLE } from './links';
import { MosaicConverter, type Picture } from './MosaicConverter';
import { buildPage, INITIAL_STATE, reduce, type DemoAction } from './pages';
import { Service } from './Service';
import { playBell, playKey } from './sound';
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
  // A Videotex service reached over a WebSocket replaces the fictional one while connected.
  const [address, setAddress] = useState('');
  const [liveUrl, setLiveUrl] = useState<string | null>(null);
  const live = useVideotexSocket(liveUrl, {
    baud: slow ? MINITEL_BAUD : false,
    onBeep: () => {
      if (soundRef.current) playBell();
    },
  });
  const liveRef = useRef(liveUrl);
  useEffect(() => {
    liveRef.current = liveUrl;
  });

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
      if (liveRef.current) return;
      if (/^[0-9]$/.test(event.key)) dispatch({ type: 'input', value: event.key });
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [dispatch]);

  return (
    <main className="demo">
      <header className="demo-header">
        <h1>videotex-ui</h1>
        <p className="demo-tagline">
          A React UI kit inspired by the French Minitel: a 40 × 25 screen drawn at 1,200 baud, mosaic graphics, 8
          colors, function keys, and 14 accessible components. The same components also make services for a real
          Minitel, on a server.
        </p>
        <div className="demo-actions">
          <div className="demo-command">
            <code>{INSTALL}</code>
            <CopyButton text={INSTALL} what="the install command" />
          </div>
          <GitHubStars />
        </div>
        <nav aria-label="Project">
          <ul className="demo-nav">
            <li>
              <a href={REPOSITORY}>GitHub</a>
            </li>
            <li>
              <a href={NPM}>npm</a>
            </li>
            <li>
              <a href={DOCS}>Documentation</a>
            </li>
            <li>
              <a href={CHANGELOG}>Changelog</a>
            </li>
          </ul>
        </nav>
        <nav aria-label="On this page">
          <ul className="demo-nav demo-nav-page">
            <li>
              <a href="#service-heading">Service</a>
            </li>
            <li>
              <a href="#converter-heading">Mosaic converter</a>
            </li>
            <li>
              <a href="#camera-heading">Camera</a>
            </li>
            <li>
              <a href="#modes-heading">Two modes</a>
            </li>
            <li>
              <a href="#games-heading">Games</a>
            </li>
            <li>
              <a href="#gallery-heading">Components</a>
            </li>
            <li>
              <a href="#start-heading">Get started</a>
            </li>
          </ul>
        </nav>
      </header>

      <section aria-labelledby="service-heading">
        <h2 id="service-heading">A fictional Videotex service</h2>
        <p className="demo-note">
          Type a number from 1 to 5, or use the keys under the screen, or your keyboard. Every page is drawn as a
          Minitel would at 1,200 baud.
        </p>
        <div className="demo-terminal">
          {/* While connected to a service, an input over the screen takes what is typed, on a phone too. */}
          <div className="demo-screen-frame vtx-terminal-screen">
            <Screen
              page={liveUrl ? live.page : (imported?.page ?? page)}
              revealKey={liveUrl ? `live:${liveUrl}` : revealKey}
              palette={palette}
              crt={crt}
              renderer={renderer}
              // A live service is drawn as its bytes arrive, at the line speed: no page-wide reveal.
              baud={!liveUrl && slow ? MINITEL_BAUD : false}
              onRevealEnd={() => setDisplayed(revealKey)}
              aria-label={liveUrl ? `Videotex service at ${liveUrl}` : imported ? `Videotex file ${imported.name}` : 'Fictional Videotex service'}
              cursor={liveUrl ? live.cursor : null}
            >
              {!liveUrl && !imported ? <Service state={state} dispatch={dispatch} shown={shown} labels={labels} /> : undefined}
            </Screen>
            {liveUrl && <input className="vtx-terminal-input" aria-label="Type to the service" {...live.inputProps} />}
          </div>
          <FunctionKeys
            shortcuts
            layout={layout}
            labels={labels}
            onKey={(key) => {
              if (liveUrl) {
                live.sendKey(key);
                return;
              }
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
          <label className="demo-file">
            Open a .vdt file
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

        <form
          className="demo-live"
          onSubmit={(event) => {
            event.preventDefault();
            setImported(null);
            setLiveUrl(liveUrl ? null : address.trim() || null);
          }}
        >
          <label>
            Videotex service over WebSocket
            <input
              type="url"
              placeholder="wss://…"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              disabled={liveUrl !== null}
              required
            />
          </label>
          <button type="submit">{liveUrl ? 'Disconnect' : 'Connect'}</button>
          <span className="demo-status" role="status">
            {liveUrl ? { idle: '', connecting: 'Connecting…', open: 'Connected: tap or click the screen, then type.', closed: 'Connection closed.', error: 'Connection failed.' }[live.status] : ''}
          </span>
        </form>
        <p className="demo-note">
          Shows a real service with <code>useVideotexSocket</code>: the function keys and what you type go to it. A page
          served over https can only open wss:// addresses. To try <a href={SERVICE_EXAMPLE}>the example service</a>, run it
          and this demo on your computer (<code>npm run dev</code>), then connect to <code>ws://localhost:8080</code>.
        </p>
      </section>

      <MosaicConverter
        shownUrl={shown?.url ?? null}
        onShow={(picture) => {
          setShown(picture);
          dispatch({ type: 'picture' });
          document.querySelector('.demo-terminal')?.scrollIntoView();
        }}
      />

      <Camera palette={palette} crt={crt} />

      <TwoModes palette={palette} crt={crt} baud={slow ? MINITEL_BAUD : false} sound={sound} />

      <Games />

      <Gallery />

      <GetStarted />

      <footer className="demo-footer">
        <p>
          videotex-ui {__VIDEOTEX_UI_VERSION__}. Code under the MIT license, Videotex UI font under the SIL Open Font
          License 1.1. <a href={REPOSITORY}>Source on GitHub</a>.
        </p>
        <p>
          Minitel is a registered trademark of Orange. videotex-ui is an independent project inspired by the Minitel:
          it is not affiliated with Orange, nor sponsored or endorsed by it. <a href={LEGAL}>Legal notes</a>.
        </p>
      </footer>
    </main>
  );
}
