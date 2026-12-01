// The pages of the service: React components, as in a browser. The server draws them for a Minitel.
import { Divider, InputField, KeyHint, Menu, PageBuilder, Screen, StatusRow, TextArea, Title } from 'videotex-ui';

export const SERVICE = 'MINI SERVICE';

export interface Post {
  readonly name: string;
  readonly text: string;
  readonly time: string;
}

/** A blue band at the top of the page, where the title goes. */
function band(rows: number): PageBuilder {
  return new PageBuilder().fill(1, 0, rows, 40, { bg: 'blue' });
}

// The key names as printed on the Minitel keyboard: Envoi, Sommaire, Suite…
const FR = 'fr';

export function Home({ message = '' }: { message?: string }) {
  const page = band(4)
    .moveTo(6, 2)
    .print('Choose a page:', { fg: 'cyan' })
    .moveTo(20, 2)
    .print('Your choice:')
    .build();
  return (
    <Screen page={page}>
      <StatusRow left={SERVICE} message={message} right="HOME" />
      <Title level={1} row={3} col={4} bg="blue">
        HELLO
      </Title>
      <Menu row={8} col={2} spacing={2} items={['Guestbook', 'Sign the guestbook', 'Your Minitel']} />
      <InputField label="Your choice" name="choice" type="digits" row={20} col={15} size={1} />
      <KeyHint name="send" labels={FR} row={20} col={18}>
        to open
      </KeyHint>
      <Divider row={22} />
      <KeyHint name="guide" labels={FR} row={23} col={2}>
        what the keys do
      </KeyHint>
    </Screen>
  );
}

/** Posts per page of the guestbook. */
export const PER_PAGE = 4;

export function Guestbook({ posts, index, message = '' }: { posts: readonly Post[]; index: number; message?: string }) {
  const pages = Math.max(1, Math.ceil(posts.length / PER_PAGE));
  const b = band(3);
  if (posts.length === 0) b.moveTo(6, 2).print('No message yet. Be the first!', { fg: 'cyan' });
  posts.slice(index * PER_PAGE, (index + 1) * PER_PAGE).forEach((post, i) => {
    const row = 5 + i * 4;
    b.moveTo(row, 2).print(post.name, { fg: 'yellow' }).moveTo(row, 34).print(post.time, { fg: 'cyan' });
    // The message, cut into lines of 36 characters.
    for (let line = 0; line < 2; line++) b.moveTo(row + 1 + line, 2).print(post.text.slice(line * 36, (line + 1) * 36));
  });
  return (
    <Screen page={b.build()}>
      <StatusRow left={SERVICE} message={message} right={`${index + 1}/${pages}`} />
      <Title level={1} row={2} col={2} size="double-height" bg="blue">
        GUESTBOOK
      </Title>
      <Divider row={22} />
      <KeyHint name="next" labels={FR} row={23} col={1}>
        more
      </KeyHint>
      <KeyHint name="index" labels={FR} row={23} col={16}>
        home
      </KeyHint>
    </Screen>
  );
}

export function Sign({ message = '' }: { message?: string }) {
  const page = band(3)
    .moveTo(5, 2)
    .print('Name:', { fg: 'cyan' })
    .moveTo(8, 2)
    .print('Message:', { fg: 'cyan' })
    .build();
  return (
    <Screen page={page}>
      <StatusRow left={SERVICE} message={message} right="SIGN" />
      <Title level={1} row={2} col={2} size="double-height" bg="blue">
        SIGN THE GUESTBOOK
      </Title>
      <InputField label="Name" name="name" row={5} col={8} size={16} fg="yellow" />
      <TextArea label="Message" name="text" row={10} col={2} width={36} rows={2} />
      <Divider row={20} />
      <KeyHint name="next" labels={FR} row={21} col={1}>
        next field
      </KeyHint>
      <KeyHint name="correction" labels={FR} row={21} col={20}>
        erase
      </KeyHint>
      <KeyHint name="send" labels={FR} row={23} col={1}>
        post
      </KeyHint>
      <KeyHint name="index" labels={FR} row={23} col={16}>
        home
      </KeyHint>
    </Screen>
  );
}

export function YourMinitel({ identity, seconds }: { identity: string | null; seconds: number }) {
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const page = band(3)
    .moveTo(6, 2)
    .print('It answered the identification request', { fg: 'cyan' })
    .moveTo(7, 2)
    .print('(PRO1 ENQROM) with:', { fg: 'cyan' })
    .moveTo(9, 4)
    .print(identity ?? 'no answer yet', { fg: 'yellow', size: 'double-size' })
    .moveTo(13, 2)
    .print('maker, type and software version.')
    .moveTo(16, 2)
    .print('Connected for', { fg: 'cyan' })
    .moveTo(18, 4)
    .print(time, { fg: 'green', size: 'double-size' })
    .moveTo(20, 2)
    .print('Each second sends only what changes.')
    .build();
  return (
    <Screen page={page}>
      <StatusRow left={SERVICE} right="MINITEL" />
      <Title level={1} row={2} col={2} size="double-height" bg="blue">
        YOUR MINITEL
      </Title>
      <Divider row={22} />
      <KeyHint name="index" labels={FR} row={23} col={1}>
        home
      </KeyHint>
    </Screen>
  );
}

export function Help() {
  const keys: [string, string][] = [
    ['Envoi', 'sends what you typed'],
    ['Correction', 'erases a character'],
    ['Annulation', 'erases the field'],
    ['Suite, Retour', 'next or previous field'],
    ['Répétition', 'shows the page again'],
    ['Sommaire', 'back to the home page'],
  ];
  const b = band(3);
  keys.forEach(([key, what], i) => {
    b.moveTo(6 + i * 2, 2).print(key, { fg: 'yellow' }).moveTo(6 + i * 2, 17).print(what);
  });
  return (
    <Screen page={b.build()}>
      <StatusRow left={SERVICE} right="HELP" />
      <Title level={1} row={2} col={2} size="double-height" bg="blue">
        THE KEYS
      </Title>
      <Divider row={22} />
      <KeyHint name="index" labels={FR} row={23} col={1}>
        home
      </KeyHint>
    </Screen>
  );
}
