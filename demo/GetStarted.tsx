import { CopyButton } from './CopyButton';
import { CHANGELOG, DOCS, docs, INSTALL, ISSUES, SERVICE_EXAMPLE, SHADCN, SPECS, STACKBLITZ } from './links';

const EXAMPLE = `import { FunctionKeys, Menu, PageBuilder, Screen, Title } from 'videotex-ui';
import 'videotex-ui/styles.css';

const background = new PageBuilder()
  .fill(1, 0, 3, 40, { bg: 'blue' })
  .moveTo(23, 2).print('Your choice, then ').print(' Send ', { inverse: true, fg: 'green' })
  .build();

export function Home() {
  return (
    <>
      <Screen page={background} crt baud={1200} aria-label="My service">
        <Title row={3} col={2} bg="blue">MY SERVICE</Title>
        <Menu row={6} col={2} items={['News', 'Weather']} onSelect={(index) => console.log(index)} />
      </Screen>
      <FunctionKeys shortcuts onSend={() => console.log('Send')} />
    </>
  );
}`;

const ELEMENT = `<videotex-screen src="home.vdt" baud="1200"></videotex-screen>

<script type="module">
  import { defineVideotexScreen } from 'videotex-ui/element';
  defineVideotexScreen();
</script>`;

const SERVER = `import { InputField, PageBuilder, Screen, StatusRow, Title } from 'videotex-ui';
import { VideotexSession } from 'videotex-ui/server';
import { WebSocketServer } from 'ws';

const background = new PageBuilder().moveTo(10, 2).print('Code:', { fg: 'cyan' }).build();

const Login = ({ message = '' }) => (
  <Screen page={background}>
    <StatusRow left="MY SERVICE" message={message} />
    <InputField label="Code" name="code" type="digits" row={10} col={8} size={4} />
  </Screen>
);

const Welcome = () => (
  <Screen page={new PageBuilder().build()}>
    <Title row={5} col={2}>WELCOME</Title>
  </Screen>
);

new WebSocketServer({ port: 8080 }).on('connection', (socket) => {
  const session = new VideotexSession({ send: (bytes) => socket.send(Buffer.from(bytes).toString('latin1')) });
  session.show(<Login />);
  socket.on('message', (data) => {
    for (const event of session.receive(data as Buffer)) {
      if (event.type !== 'key' || event.key !== 'send') continue;
      if (event.values.code === '3615') session.show(<Welcome />);
      // Only the message goes to the Minitel, and the code typed stays.
      else session.update(<Login message="WRONG CODE" />);
    }
  });
});`;

function Command({ text, what }: { text: string; what: string }) {
  return (
    <div className="demo-command">
      <code>{text}</code>
      <CopyButton text={text} what={what} />
    </div>
  );
}

/** Code with a copy button. It may scroll sideways on a small screen: it takes the focus, for the keyboard. */
function CodeBlock({ code, language, label }: { code: string; language: string; label: string }) {
  return (
    <div className="demo-code-block">
      <div className="demo-code-head">
        <span aria-hidden="true">{language}</span>
        <CopyButton text={code} what={label} />
      </div>
      <pre tabIndex={0} role="region" aria-label={label}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function GetStarted() {
  return (
    <section className="demo-start" aria-labelledby="start-heading">
      <h2 id="start-heading">Get started</h2>
      <p className="demo-note">
        React 18 or later. The package has no other dependency. To try it without installing anything,{' '}
        <a href={STACKBLITZ}>open a small example service on StackBlitz</a>.
      </p>
      <h3>With npm</h3>
      <Command text={INSTALL} what="the npm command" />
      <CodeBlock code={EXAMPLE} language="TSX" label="the example" />
      <h3>Without React</h3>
      <p className="demo-note">
        <code>videotex-ui/element</code> registers <code>&lt;videotex-screen&gt;</code>, a custom element for Vue, Svelte,
        Angular or plain HTML. It draws a page or a .vdt file on a canvas, keeps its text for screen readers, and has
        no React inside.
      </p>
      <CodeBlock code={ELEMENT} language="HTML" label="the custom element example" />
      <h3>Minitel services, on a server</h3>
      <p className="demo-note">
        <code>videotex-ui/server</code> draws the same components on a server, for a Minitel or an emulator connected
        over a WebSocket. It echoes what is typed in the input fields and handles Correction, Annulation, Suite,
        Retour and Répétition as the Minitel specifications recommend; the service gets Envoi with the values typed.{' '}
        <a href={docs('minitel-services-in-react-videotex-uiserver')}>How it works</a>, and{' '}
        <a href={SERVICE_EXAMPLE}>an example service</a> to run with <code>npm start</code>.
      </p>
      <CodeBlock code={SERVER} language="TSX, Node" label="the server example" />
      <h3>With the shadcn CLI</h3>
      <p className="demo-note">
        Copies the source of every component into <code>components/videotex/</code>.{' '}
        <a href={docs('with-the-shadcn-cli')}>One component at a time</a> works too.
      </p>
      <Command text={SHADCN} what="the shadcn command" />
      <h3>Read more</h3>
      <ul className="demo-links">
        <li>
          <a href={DOCS}>Documentation</a>: every component and prop, the page builder, the renderers
        </li>
        <li>
          <a href={docs('videotex-streams-vdt')}>Videotex streams</a>: read and write .vdt files
        </li>
        <li>
          <a href={docs('live-services-over-websocket')}>Live services</a>: connect a screen to a Videotex service
        </li>
        <li>
          <a href={SPECS}>Specifications</a>: each value and its source in the Minitel 1B specifications
        </li>
        <li>
          <a href={CHANGELOG}>Changelog</a> and <a href={ISSUES}>issues</a>
        </li>
      </ul>
    </section>
  );
}
