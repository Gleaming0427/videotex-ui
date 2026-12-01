// A Minitel service over WebSocket, written with videotex-ui: npm start, then connect a Minitel
// emulator to ws://localhost:8080 (the videotex-ui demo has one: "Connect to a live service").
import { VideotexSession, type VideotexSessionEvent } from 'videotex-ui/server';
import { WebSocketServer, type RawData } from 'ws';
import { Guestbook, Help, Home, PER_PAGE, Sign, YourMinitel, type Post } from './pages.tsx';

const PORT = Number(process.env.PORT ?? 8080);

/** Shared by everyone connected, kept in memory: they go when the server stops. */
const posts: Post[] = [];

type Place = 'home' | 'guestbook' | 'sign' | 'minitel' | 'help';

function bytesOf(data: RawData): Uint8Array {
  if (Array.isArray(data)) return Buffer.concat(data);
  return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}

const server = new WebSocketServer({ port: PORT });
console.log(`Minitel service on ws://localhost:${PORT}`);

server.on('connection', (socket) => {
  // One character per byte, in text frames, as Minitel emulators expect.
  const session = new VideotexSession({ send: (bytes) => socket.send(Buffer.from(bytes).toString('latin1')) });
  const connected = Date.now();
  let place: Place = 'home';
  let page = 0;
  let identity: string | null = null;
  let clock: ReturnType<typeof setInterval> | undefined;

  const minitel = () => <YourMinitel identity={identity} seconds={Math.floor((Date.now() - connected) / 1000)} />;

  function go(next: Place, message = '') {
    place = next;
    clearInterval(clock);
    if (next === 'home') session.show(<Home message={message} />);
    else if (next === 'guestbook') session.show(<Guestbook posts={posts} index={page} message={message} />);
    else if (next === 'sign') session.show(<Sign message={message} />);
    else if (next === 'help') session.show(<Help />);
    else {
      session.show(minitel());
      // Only the digits that change go to the Minitel, each second.
      clock = setInterval(() => session.update(minitel()), 1000);
    }
  }

  /** A message on the service row, and the bell: the page stays, with what was typed. */
  function warn(message: string) {
    if (place === 'home') session.update(<Home message={message} />);
    else if (place === 'sign') session.update(<Sign message={message} />);
    session.bell();
  }

  function onKey(event: Extract<VideotexSessionEvent, { type: 'key' }>) {
    if (event.key === 'index') return go('home');
    if (event.key === 'guide') return go('help');
    if (place === 'home' && event.key === 'send') {
      const choice = event.values.choice;
      if (choice === '1') {
        page = 0;
        return go('guestbook');
      }
      if (choice === '2') return go('sign');
      if (choice === '3') return go('minitel');
      session.setValue('choice', '');
      return warn('TYPE 1, 2 OR 3');
    }
    if (place === 'guestbook' && (event.key === 'next' || event.key === 'back')) {
      const pages = Math.max(1, Math.ceil(posts.length / PER_PAGE));
      const next = page + (event.key === 'next' ? 1 : -1);
      if (next < 0 || next >= pages) return session.bell();
      page = next;
      return go('guestbook');
    }
    if (place === 'sign' && event.key === 'send') {
      const name = event.values.name?.trim() ?? '';
      const text = event.values.text?.trim() ?? '';
      if (!name || !text) return warn('A NAME AND A MESSAGE, PLEASE');
      const now = new Date();
      posts.unshift({ name, text, time: `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}` });
      posts.splice(100);
      page = 0;
      return go('guestbook', 'THANK YOU!');
    }
    // Retour, on a page without fields: back home.
    if (event.key === 'back' && place !== 'guestbook') return go('home');
  }

  go('home');
  // Asks the Minitel who it is: PRO1 ENQROM (STUM 1B, part 2, ch. 6). It answers SOH, 3 characters, EOT.
  session.write('\x1b\x39\x7b');

  socket.on('message', (data) => {
    for (const event of session.receive(bytesOf(data))) {
      if (event.type === 'key') onKey(event);
      else if (event.type === 'identity') {
        identity = event.identity;
        if (place === 'minitel') session.update(minitel());
      }
    }
  });
  socket.on('close', () => clearInterval(clock));
});
