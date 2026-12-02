import { describe, expect, it } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import { functionKeyBytes, type FunctionKeyName } from '../src/core/keys';
import { createPage, cropPage, pageToText, type Page } from '../src/core/page';
import { renderPageDots } from '../src/core/render';
import { fieldRegion, menuItemRegion, textAreaRegion, titleRegion } from '../src/core/regions';
import { decodeVideotex, encodeVideotex, keyboardBytes, VideotexDecoder, videotexMismatches } from '../src/core/videotex';
import { composeLayers, type ScreenLayer, type VideotexField } from '../src/react/cells';
import { InputField } from '../src/react/InputField';
import { Menu } from '../src/react/Menu';
import { Screen } from '../src/react/Screen';
import { StatusRow } from '../src/react/StatusRow';
import { TextArea } from '../src/react/TextArea';
import { Title } from '../src/react/Title';
import { renderToPage, renderToVideotex, VideotexSession, type VideotexSessionEvent } from '../src/server';

const base = new PageBuilder().moveTo(10, 1).print('NAME:', { fg: 'cyan' }).moveTo(12, 1).print('CODE:', { fg: 'cyan' }).build();

function Form() {
  return (
    <Screen page={base}>
      <Title row={3} col={4}>
        HELLO
      </Title>
      <Menu items={['News', 'Weather']} row={5} col={2} />
      <InputField label="Name" name="name" row={10} col={8} size={12} fg="yellow" />
      <InputField label="Code" name="code" type="digits" row={12} col={8} size={4} />
    </Screen>
  );
}

/** The two pages look the same on a Minitel, blinking characters on and off. */
const looksSame = (a: Page, b: Page) => {
  for (const blinkOn of [true, false]) expect(renderPageDots(a, { blinkOn })).toEqual(renderPageDots(b, { blinkOn }));
};

describe('renderToPage', () => {
  it('draws the Screen page with the cells of its components, and lists its input zones', () => {
    const { page, fields } = renderToPage(<Form />);
    const expected = composeLayers(base, [
      titleRegion('HELLO', 3, 4, { fg: 'yellow', size: 'double-size' }),
      menuItemRegion('News', 1, 5, 2, { fg: 'white', numberFg: 'white' }),
      menuItemRegion('Weather', 2, 6, 2, { fg: 'white', numberFg: 'white' }),
      fieldRegion('', 12, 10, 8, { fg: 'yellow' }),
      fieldRegion('', 4, 12, 8, { fg: 'white' }),
    ]);
    looksSame(page, expected);
    expect(fields.map(({ name, top, left, width, rows, value, digits }) => ({ name, top, left, width, rows, value, digits }))).toEqual([
      { name: 'name', top: 10, left: 8, width: 12, rows: 1, value: '', digits: false },
      { name: 'code', top: 12, left: 8, width: 4, rows: 1, value: '', digits: true },
    ]);
    looksSame(composeLayers(createPage(), [fields[0]!.draw('ABC')]), composeLayers(createPage(), [fieldRegion('ABC', 12, 10, 8, { fg: 'yellow' })]));
  });

  it('lists the zones in reading order, with their label when they have no name', () => {
    const { fields } = renderToPage(
      <Screen page={createPage()}>
        <TextArea label="Message" row={14} col={2} width={30} rows={3} defaultValue="HI" />
        <InputField label="To" row={12} col={2} size={10} />
      </Screen>,
    );
    expect(fields.map(({ name, value, width, rows }) => ({ name, value, width, rows }))).toEqual([
      { name: 'To', value: '', width: 10, rows: 1 },
      { name: 'Message', value: 'HI', width: 30, rows: 3 },
    ]);
  });

  it('needs exactly one Screen, and zones with different names', () => {
    expect(() => renderToPage(<p>Hello</p>)).toThrow(/needs a Screen/);
    expect(() =>
      renderToPage(
        <>
          <Screen page={createPage()} />
          <Screen page={createPage()} />
        </>,
      ),
    ).toThrow(/several/);
    expect(() =>
      renderToPage(
        <Screen page={createPage()}>
          <InputField label="A" name="x" row={2} size={3} />
          <InputField label="B" name="x" row={3} size={3} />
        </Screen>,
      ),
    ).toThrow(/named "x"/);
  });

  it('gives the bytes of the page, which a Minitel draws back the same', () => {
    const bytes = renderToVideotex(<Form />);
    const { page } = renderToPage(<Form />);
    expect(bytes).toEqual(encodeVideotex(page));
    expect(videotexMismatches(page)).toEqual([]);
    looksSame(decodeVideotex(bytes), page);
  });
});

/** A session, and a Minitel that draws what it sends. */
function connect() {
  const minitel = new VideotexDecoder();
  const sent: Uint8Array[] = [];
  const session = new VideotexSession({
    send: (bytes) => {
      sent.push(bytes);
      minitel.write(bytes);
    },
  });
  const events: VideotexSessionEvent[] = [];
  const type = (text: string) => events.push(...session.receive(keyboardBytes(text)));
  const press = (key: FunctionKeyName, starred = false) =>
    events.push(...session.receive(starred ? Uint8Array.of(0x2a, ...functionKeyBytes(key)) : functionKeyBytes(key)));
  const line = (row: number) => pageToText(minitel.page).split('\n')[row] ?? '';
  return { minitel, sent, session, events, type, press, line };
}

describe('VideotexSession', () => {
  it('shows a page with the cursor at the end of the first zone', () => {
    const { minitel, sent, session } = connect();
    session.show(<Form />);
    expect(sent).toHaveLength(1);
    looksSame(minitel.page, renderToPage(<Form />).page);
    expect(minitel.cursor).toEqual({ row: 10, col: 8, visible: true });
    expect(session.field).toBe('name');
    expect(session.values).toEqual({ name: '', code: '' });
  });

  it('echoes what is typed in the zone, with a few bytes per character', () => {
    const { minitel, sent, session, type, line } = connect();
    session.show(<Form />);
    for (const char of 'Zoé') type(char);
    expect(session.values.name).toBe('Zoé');
    expect(line(10)).toContain('NAME:  Zoé.........');
    expect(minitel.cursor).toEqual({ row: 10, col: 11, visible: true });
    looksSame(minitel.page, composeLayers(renderToPage(<Form />).page, [fieldRegion('Zoé', 12, 10, 8, { fg: 'yellow' })]));
    // US, row, column, then yellow and the character; the cursor is then where the next one goes.
    expect([...sent[1]!]).toEqual([0x1f, 0x4a, 0x49, 0x1b, 0x43, 0x5a]);
    expect([...sent[3]!]).toEqual([0x1f, 0x4a, 0x4b, 0x1b, 0x43, 0x19, 0x42, 0x65]);
  });

  it('keeps to the size of a zone, and to digits in a digits zone', () => {
    const { session, type, press } = connect();
    session.show(<Form />);
    type('ABCDEFGHIJKLMNOP');
    expect(session.values.name).toBe('ABCDEFGHIJKL');
    press('next');
    type('12a3x45');
    expect(session.values).toEqual({ name: 'ABCDEFGHIJKL', code: '1234' });
  });

  it('erases with Correction and Annulation, then hands them over on an empty zone', () => {
    const { session, events, type, press, line } = connect();
    session.show(<Form />);
    type('ABC');
    press('correction');
    expect(session.values.name).toBe('AB');
    expect(line(10)).toContain('NAME:  AB..........');
    press('cancel');
    expect(session.values.name).toBe('');
    expect(line(10)).toContain('NAME:  ............');
    expect(events).toEqual([]);
    press('correction');
    press('cancel');
    expect(events.map((event) => event.type === 'key' && event.key)).toEqual(['correction', 'cancel']);
  });

  it('goes from zone to zone with Suite and Retour', () => {
    const { minitel, session, type, press } = connect();
    session.show(<Form />);
    press('next');
    expect(session.field).toBe('code');
    expect(minitel.cursor).toMatchObject({ row: 12, col: 8 });
    type('42');
    press('next');
    expect(session.field).toBe('name');
    press('back');
    expect(session.field).toBe('code');
    expect(minitel.cursor).toMatchObject({ row: 12, col: 10 });
  });

  it('clears every zone with *Annulation, and keeps the * out of the zone before a key', () => {
    const { session, events, type, press, line } = connect();
    session.show(<Form />);
    type('AB');
    press('next');
    type('12');
    press('cancel', true);
    expect(session.values).toEqual({ name: '', code: '' });
    expect(session.field).toBe('name');
    expect(line(12)).toContain('CODE:  ....');
    type('A');
    press('index', true);
    expect(session.values.name).toBe('A');
    expect(line(10)).toContain('NAME:  A...........');
    expect(events).toEqual([{ type: 'key', key: 'index', starred: true, field: 'name', values: { name: 'A', code: '' } }]);
  });

  it('sends the page again with what was typed on Répétition', () => {
    const { minitel, sent, session, type, press } = connect();
    session.show(<Form />);
    type('MAX');
    const before = sent.length;
    press('repeat');
    expect(sent[before]![0]).toBe(0x0c);
    looksSame(minitel.page, composeLayers(renderToPage(<Form />).page, [fieldRegion('MAX', 12, 10, 8, { fg: 'yellow' })]));
    expect(minitel.cursor).toEqual({ row: 10, col: 11, visible: true });
  });

  it('hands Envoi over with the values', () => {
    const { session, events, type, press } = connect();
    session.show(<Form />);
    type('ZOE');
    press('send');
    expect(events).toEqual([{ type: 'key', key: 'send', starred: false, field: 'name', values: { name: 'ZOE', code: '' } }]);
  });

  it('redraws a zone with a background over what the Minitel shows', () => {
    const page = (
      <Screen page={createPage()}>
        <InputField label="Search" row={8} col={4} size={10} fg="black" bg="cyan" />
      </Screen>
    );
    const { minitel, session, type, press } = connect();
    session.show(page);
    type('PARIS');
    press('correction');
    // The zone needs a delimiter, a cyan space, in column 3: videotexMismatches lists it on the page sent.
    const shown = decodeVideotex(renderToVideotex(page));
    looksSame(minitel.page, composeLayers(shown, [fieldRegion('PARI', 10, 8, 4, { fg: 'black', bg: 'cyan' })]));
  });

  it('rewrites whole rows when the cells alone cannot show the zone', () => {
    // A zone that turns blue once something is typed: the blue needs a delimiter before the zone.
    const draw = (value: string): ScreenLayer => {
      const b = new PageBuilder().moveTo(10, 8).print(value.padEnd(8, '.'), { bg: value ? 'blue' : 'black' });
      return { top: 10, left: 8, cells: cropPage(b.build(), 10, 8, 1, 8) };
    };
    const field: VideotexField = { name: 'x', top: 10, left: 8, width: 8, rows: 1, value: '', digits: false, draw };
    const { minitel, sent, session, type } = connect();
    session.show({ page: composeLayers(base, [draw('')]), fields: [field] });
    const shown = minitel.page;
    type('A');
    expect(sent[1]![0]).toBe(0x1f);
    expect(sent[1]!.length).toBeGreaterThan(20);
    // As close as a whole page would be: only the cells a Minitel cannot show differ.
    const expected = composeLayers(shown, [draw('A')]);
    looksSame(minitel.page, decodeVideotex(encodeVideotex(expected)));
  });

  it('fills a TextArea line by line', () => {
    const page = (
      <Screen page={createPage()}>
        <TextArea label="Message" row={14} col={2} width={5} rows={2} />
      </Screen>
    );
    const { minitel, session, type } = connect();
    session.show(page);
    type('HELLO WO');
    expect(minitel.cursor).toMatchObject({ row: 15, col: 5 });
    looksSame(minitel.page, composeLayers(renderToPage(page).page, [textAreaRegion('HELLO WO', 5, 2, 14, 2)]));
    type('RLD');
    expect(session.values.Message).toBe('HELLO WORL');
  });

  it('hands everything over on a page without zones, with the cursor hidden', () => {
    const { minitel, sent, session, events, type, press } = connect();
    session.show(new PageBuilder().moveTo(1, 0).print('MENU').build());
    expect(sent[0]!.at(-1)).toBe(0x14);
    expect(minitel.cursor.visible).toBe(false);
    type('2');
    press('send');
    events.push(...session.receive('\x01Cu<\x04'));
    expect(events).toEqual([
      { type: 'char', char: '2' },
      { type: 'key', key: 'send', starred: false, field: null, values: {} },
      { type: 'identity', identity: 'Cu<' },
    ]);
  });

  it('updates only the cells that change, and keeps what was typed', () => {
    const Page = ({ message, time }: { message: string; time: string }) => (
      <Screen page={base}>
        <StatusRow left="SERVICE" message={message} right={time} />
        <InputField label="Name" name="name" row={10} col={8} size={12} fg="yellow" />
      </Screen>
    );
    const { minitel, sent, session, type, line } = connect();
    session.update(<Page message="" time="10:41" />);
    expect(sent[0]![0]).toBe(0x0c);
    type('MAX');
    const before = sent.length;
    session.update(<Page message="" time="10:42" />);
    // One digit: US, the cell, the cursor back in its zone.
    expect(sent.length).toBe(before + 1);
    expect(sent[before]!.length).toBeLessThan(16);
    expect(line(0)).toContain('10:42');
    session.update(<Page message="TYPE YOUR NAME" time="10:42" />);
    expect(line(0)).toContain('TYPE YOUR NAME');
    expect(session.values.name).toBe('MAX');
    expect(minitel.cursor).toEqual({ row: 10, col: 11, visible: true });
    const typed = composeLayers(renderToPage(<Page message="TYPE YOUR NAME" time="10:42" />).page, [fieldRegion('MAX', 12, 10, 8, { fg: 'yellow' })]);
    looksSame(minitel.page, decodeVideotex(encodeVideotex(typed)));
    // Nothing changed, nothing sent.
    const now = sent.length;
    session.update(<Page message="TYPE YOUR NAME" time="10:42" />);
    expect(sent.length).toBe(now);
    // No zone left: the cursor goes.
    session.update(<Screen page={base} />);
    expect(minitel.cursor.visible).toBe(false);
    expect(session.values).toEqual({});
  });

  it('changes a zone, moves the cursor, rings and writes for the service', () => {
    const { minitel, session, line } = connect();
    session.show(<Form />);
    session.setValue('code', '99x12345');
    expect(session.values.code).toBe('9912');
    expect(line(12)).toContain('CODE:  9912');
    session.focus('code');
    expect(minitel.cursor).toMatchObject({ row: 12, col: 11 });
    session.bell();
    expect(minitel.bells).toBe(1);
    session.write('\x1f\x40\x41ERROR');
    expect(line(0).startsWith('ERROR')).toBe(true);
    looksSame(session.page, minitel.page);
    expect(() => session.focus('nope')).toThrow(/nope/);
  });
});
