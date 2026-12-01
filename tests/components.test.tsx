// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import { createPage } from '../src/core/page';
import { Frame } from '../src/react/Frame';
import { FunctionKeys } from '../src/react/FunctionKeys';
import { InputField } from '../src/react/InputField';
import { Menu } from '../src/react/Menu';
import { Mosaic } from '../src/react/Mosaic';
import type { MosaicImage } from '../src/core/image';
import { Screen } from '../src/react/Screen';
import { StatusRow } from '../src/react/StatusRow';
import { Title } from '../src/react/Title';
import { BigText } from '../src/react/BigText';
import { Divider } from '../src/react/Divider';
import { KeyHint } from '../src/react/KeyHint';
import { ProgressBar } from '../src/react/ProgressBar';
import { Table } from '../src/react/Table';
import { TextArea } from '../src/react/TextArea';

afterEach(cleanup);

const page = createPage();
const onScreen = (ui: React.ReactNode) => render(<Screen page={page}>{ui}</Screen>);

describe('Screen layer', () => {
  it('sends the characters of the components with the page during a progressive display', () => {
    vi.useFakeTimers();
    const onRevealEnd = vi.fn();
    // At 1200 baud a character takes 10 bits: 8.33 ms. Sent in reading order: A, B (title, row 3), then X, Y (page, row 5).
    const background = new PageBuilder().moveTo(5, 0).print('XY').build();
    const { container } = render(
      <Screen page={background} baud={1200} onRevealEnd={onRevealEnd}>
        <Title row={3} col={2} size="normal">
          AB
        </Title>
      </Screen>,
    );
    const ms = (element: Element | undefined) => parseFloat((element as HTMLElement).style.animationDelay);
    const title = [...container.querySelectorAll('[data-vtx-timed] > .vtx-cell')];
    const grid = [...container.querySelectorAll('.vtx-grid > .vtx-cell')];
    expect(title.map(ms).map(Math.round)).toEqual([8, 17]);
    expect([grid[5 * 40], grid[5 * 40 + 1]].map(ms).map(Math.round)).toEqual([25, 33]);
    // The display lasts for the 4 characters, not only the 2 of the page.
    act(() => vi.advanceTimersByTime(20));
    expect(onRevealEnd).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(20));
    expect(onRevealEnd).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('gives no delays to the components when the page shows at once', () => {
    const { container } = onScreen(<Title row={3} col={2}>AB</Title>);
    const cells = [...container.querySelectorAll<HTMLElement>('[data-vtx-timed] > .vtx-cell')];
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((cell) => cell.style.animationDelay === '')).toBe(true);
  });

  it('places children on the grid, outside the hidden cell grid', () => {
    const { container, getByRole } = onScreen(<Title row={3} col={2}>HELLO</Title>);
    const heading = getByRole('heading', { name: 'HELLO' });
    expect(heading.closest('.vtx-layer')).not.toBeNull();
    expect(heading.style.gridRow).toBe('3 / span 2');
    expect(heading.style.gridColumn).toBe('3 / span 10');
    expect(container.querySelector('.vtx-grid')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders no layer without children', () => {
    const { container } = render(<Screen page={page} />);
    expect(container.querySelector('.vtx-layer')).toBeNull();
  });

  it('hides the layer while the page is drawn, then focuses an autoFocus field', () => {
    vi.useFakeTimers();
    const { container, getByRole } = render(
      <Screen page={createPage({ ...page.cells[0]![0]!, bg: 4 })} baud={1200}>
        <InputField label="Choice" size={1} row={23} col={15} autoFocus />
      </Screen>,
    );
    expect(container.querySelector('.vtx-screen')!.className).toContain('vtx-revealing');
    expect(document.activeElement).not.toBe(getByRole('textbox'));
    act(() => vi.advanceTimersByTime(20_000));
    expect(container.querySelector('.vtx-screen')!.className).not.toContain('vtx-revealing');
    expect(document.activeElement).toBe(getByRole('textbox'));
    vi.useRealTimers();
  });
});

describe('Title', () => {
  it('is a heading of the chosen level, drawn with cells on a screen', () => {
    const { getByRole, container } = onScreen(
      <Title level={3} row={5} col={0} size="normal">
        News
      </Title>,
    );
    expect(getByRole('heading', { level: 3, name: 'News' }).style.gridRow).toBe('6 / span 1');
    expect(container.querySelectorAll('.vtx-layer .vtx-cell')).toHaveLength(4);
  });

  it('is plain styled text on its own', () => {
    const { getByRole } = render(<Title fg="cyan">News</Title>);
    const heading = getByRole('heading', { level: 2, name: 'News' });
    expect(heading.className).toContain('vtx-ui');
    expect(heading.className).toContain('vtx-fg-6');
  });
});

describe('StatusRow', () => {
  it('announces its message, on a screen and on its own', () => {
    const screen = onScreen(<StatusRow left="SERVICE" message="Saved" right="1/4" />);
    expect(screen.getByRole('status').textContent).toBe('Saved');
    expect(screen.container.querySelectorAll('.vtx-layer .vtx-cell')).toHaveLength(36);
    screen.unmount();
    const alone = render(<StatusRow left="SERVICE" message="Saved" />);
    expect(alone.getByRole('status').textContent).toBe('Saved');
    expect(alone.container.firstElementChild!.className).toContain('vtx-status');
  });
});

describe('Frame', () => {
  it('is a section named by its title, with children inside or on the screen', () => {
    const screen = onScreen(
      <Frame row={5} col={1} height={6} width={20} title="Help">
        <Title row={8} col={3} size="normal">
          Inside
        </Title>
      </Frame>,
    );
    const section = screen.getByRole('region', { name: 'Help' });
    expect(section.className).toContain('vtx-sublayer');
    expect(screen.getByRole('heading', { name: 'Inside' }).style.gridRow).toBe('9 / span 1');
    screen.unmount();
    const alone = render(
      <Frame title="Help">
        <p>Body</p>
      </Frame>,
    );
    expect(alone.getByRole('region', { name: 'Help' }).textContent).toContain('Body');
  });
});

describe('Menu', () => {
  const items = ['News', 'Weather', 'Trains'];

  it('lists numbered buttons and reports the chosen item', () => {
    const onSelect = vi.fn();
    const { getByRole } = onScreen(<Menu row={10} col={2} items={items} onSelect={onSelect} />);
    expect(getByRole('list', { name: 'Menu' })).toBeTruthy();
    fireEvent.click(getByRole('button', { name: '2 Weather' }));
    expect(onSelect).toHaveBeenCalledWith(1);
    expect(getByRole('button', { name: '3 Trains' }).closest('li')!.style.gridRow).toBe('13 / span 1');
  });

  it('moves with the arrow keys and jumps with digits, one item in the tab order', () => {
    const { getByRole, getAllByRole } = render(<Menu items={items} />);
    const buttons = getAllByRole('button');
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(buttons[1]);
    fireEvent.keyDown(buttons[1]!, { key: 'ArrowUp' });
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(buttons[2]);
    fireEvent.keyDown(buttons[2]!, { key: '1' });
    expect(document.activeElement).toBe(getByRole('button', { name: '1 News' }));
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
  });

  it('highlights the focused item on a screen', () => {
    const { getByRole, container } = onScreen(<Menu row={10} col={2} items={items} />);
    const inverseCells = () => container.querySelectorAll('.vtx-layer .vtx-bg-7').length;
    const before = inverseCells();
    act(() => getByRole('button', { name: '1 News' }).focus());
    expect(inverseCells()).toBeGreaterThan(before);
  });
});

describe('InputField', () => {
  it('draws dots and the value on a screen over a transparent input', () => {
    const { getByRole, container } = onScreen(<InputField label="Code" size={4} row={20} col={5} defaultValue="12" />);
    const input = getByRole('textbox', { name: 'Code' }) as HTMLInputElement;
    expect(input.hasAttribute('data-vtx-field')).toBe(true);
    expect(input.className).toBe('vtx-field-input');
    const chars = [...container.querySelectorAll('.vtx-layer .vtx-char')].map((c) => c.textContent).join('');
    expect(chars).toBe('12..');
  });

  it('keeps digits only and respects the size', () => {
    const onChange = vi.fn();
    const { getByRole } = render(<InputField label="Code" size={3} type="digits" onChange={onChange} />);
    const input = getByRole('textbox', { name: 'Code' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1a2b34' } });
    expect(onChange).toHaveBeenLastCalledWith('123');
    expect(input.value).toBe('123');
    expect(input.inputMode).toBe('numeric');
    expect(input.hasAttribute('data-vtx-field')).toBe(false);
  });

  it('calls onSubmit on Enter', () => {
    const onSubmit = vi.fn();
    const { getByRole } = render(<InputField label="Name" size={8} defaultValue="Ada" onSubmit={onSubmit} />);
    fireEvent.keyDown(getByRole('textbox'), { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledWith('Ada');
  });

  it('lets FunctionKeys take Enter but not Backspace while typing on a screen', () => {
    const onKey = vi.fn();
    function Terminal() {
      const [value, setValue] = useState('');
      return (
        <>
          <Screen page={page}>
            <InputField label="Choice" size={2} row={23} col={15} value={value} onChange={setValue} />
          </Screen>
          <FunctionKeys shortcuts onKey={onKey} />
        </>
      );
    }
    const { getByRole } = render(<Terminal />);
    const input = getByRole('textbox', { name: 'Choice' });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(onKey.mock.calls).toEqual([['send']]);
  });
});

describe('Mosaic', () => {
  const picture: MosaicImage = {
    cols: 3,
    rows: 2,
    cells: [
      [{ mask: 63, fg: 1, bg: 0 }, { mask: 21, fg: 7, bg: 4 }, { mask: 0, fg: 0, bg: 0 }],
      [{ mask: 42, fg: 3, bg: 0 }, { mask: 63, fg: 2, bg: 0 }, { mask: 1, fg: 6, bg: 5 }],
    ],
  };

  it('is an image named by alt, drawn with one cell per mosaic cell', () => {
    const { getByRole, container } = render(<Mosaic data={picture} alt="A flag" palette="monochrome" scale={3} />);
    const img = getByRole('img', { name: 'A flag' });
    expect(img.className).toContain('vtx-palette-monochrome');
    expect(img.style.getPropertyValue('--vtx-px')).toBe('3px');
    expect(container.querySelectorAll('.vtx-cell')).toHaveLength(6);
    expect(container.querySelectorAll('.vtx-bg-4')).toHaveLength(1);
  });

  it('sits on the grid of a screen and is cut at its edges', () => {
    const { getByRole, container } = onScreen(<Mosaic data={picture} alt="A flag" row={24} col={38} />);
    const img = getByRole('img', { name: 'A flag' });
    expect(img.style.gridRow).toBe('25 / span 1');
    expect(img.style.gridColumn).toBe('39 / span 2');
    expect(container.querySelectorAll('.vtx-layer .vtx-cell')).toHaveLength(2);
  });

  it('shows nothing until a picture is converted', () => {
    const { container } = render(<Mosaic alt="Loading" />);
    expect(container.innerHTML).toBe('');
  });
});

const layerText = (container: HTMLElement) =>
  [...container.querySelectorAll('.vtx-layer .vtx-cell')].map((cell) => cell.textContent || ' ').join('');

describe('KeyHint', () => {
  it('is text on a screen, read as the key and what it does', () => {
    const { container, getByText } = onScreen(
      <KeyHint name="next" row={23} col={2}>
        next page
      </KeyHint>,
    );
    const hint = getByText('Next: next page').parentElement!;
    expect(hint.tagName).toBe('P');
    expect(hint.style.gridRow).toBe('24 / span 1');
    expect(layerText(container)).toBe(' Next  next page');
  });

  it('is a button with onPress, in green for Send, with the Minitel names in French', () => {
    const onPress = vi.fn();
    const { getByRole, container } = onScreen(
      <KeyHint name="send" labels="fr" onPress={onPress} row={24} col={0}>
        envoyer
      </KeyHint>,
    );
    fireEvent.click(getByRole('button', { name: 'Envoi: envoyer' }));
    expect(onPress).toHaveBeenCalledOnce();
    expect(container.querySelectorAll('.vtx-layer .vtx-bg-2')).toHaveLength(7);
  });

  it('shows the key in a kbd element on its own', () => {
    const onPress = vi.fn();
    const { getByRole } = render(
      <KeyHint name="guide" onPress={onPress}>
        help
      </KeyHint>,
    );
    const button = getByRole('button', { name: 'Guide help' });
    expect(button.querySelector('kbd')!.textContent).toBe('Guide');
    expect(button.className).toContain('vtx-key-hint');
  });
});

describe('ProgressBar', () => {
  it('is a progress bar for assistive technologies, drawn with mosaic cells on a screen', () => {
    const { getByRole, container } = onScreen(<ProgressBar label="Sending" value={130} max={200} width={10} row={12} col={2} />);
    const bar = getByRole('progressbar', { name: 'Sending' });
    expect([bar.getAttribute('aria-valuenow'), bar.getAttribute('aria-valuemax')]).toEqual(['130', '200']);
    expect(container.querySelectorAll('.vtx-layer .vtx-cell')).toHaveLength(10);
    expect(bar.style.gridColumn).toBe('3 / span 10');
  });

  it('moves by half cells on its own too, and can show the percentage', () => {
    const { getByRole } = render(<ProgressBar label="Download" value={1} max={3} width={10} showValue />);
    const bar = getByRole('progressbar', { name: 'Download' });
    expect((bar.querySelector('.vtx-progress-fill') as HTMLElement).style.width).toBe('35%');
    expect(bar.textContent).toBe('33%');
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
  });

  it('keeps aria-valuenow inside the range', () => {
    const { getByRole } = render(<ProgressBar label="Over" value={150} />);
    expect(getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  });
});

describe('BigText', () => {
  it('is a heading drawn with 3 × 4 mosaic cells per character on a screen', () => {
    const { getByRole, container } = onScreen(
      <BigText level={1} row={1} col={2}>
        HI
      </BigText>,
    );
    const heading = getByRole('heading', { level: 1, name: 'HI' });
    expect(heading.style.gridRow).toBe('2 / span 4');
    expect(heading.style.gridColumn).toBe('3 / span 6');
    expect(container.querySelectorAll('.vtx-layer .vtx-cell')).toHaveLength(24);
  });

  it('is a paragraph of mosaic cells on its own', () => {
    const { getByText, container } = render(<BigText scale={3}>OK</BigText>);
    const paragraph = getByText('OK').parentElement!;
    expect(paragraph.tagName).toBe('P');
    expect(paragraph.className).toContain('vtx-mosaic');
    expect(paragraph.style.getPropertyValue('--vtx-px')).toBe('3px');
    expect(container.querySelectorAll('.vtx-cell')).toHaveLength(24);
  });
});

describe('Table', () => {
  const columns = [{ header: 'Train', width: 8 }, { header: 'Time', width: 5, align: 'right' as const }];
  const rows = [
    ['Lyon', '08:15'],
    ['Marseille-Saint-Charles', '09:02'],
  ];

  it('is a table with the full texts for screen readers, cut on the screen', () => {
    const { getByRole, getAllByRole, container } = onScreen(<Table caption="Departures" columns={columns} rows={rows} row={5} col={2} />);
    expect(getByRole('table', { name: 'Departures' })).toBeTruthy();
    expect(getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Train', 'Time']);
    expect(getAllByRole('cell').map((cell) => cell.textContent)).toContain('Marseille-Saint-Charles');
    const lines = [...container.querySelectorAll<HTMLElement>('.vtx-layer .vtx-cells')][0]!;
    expect(lines.style.gridTemplateRows).toBe('repeat(3, var(--vtx-cell-h))');
    // Only the texts are written: the gaps (here shown as spaces) stay transparent.
    expect(layerText(container)).toBe('Train     Time' + 'Lyon     08:15' + 'Marseill 09:02');
    expect(container.querySelectorAll('.vtx-layer .vtx-cell-empty')).toHaveLength(5 + 5 + 1);
  });

  it('is a styled table on its own, with leaders and column colors', () => {
    const { getByRole, container } = render(
      <Table caption="Status" columns={[{ width: 10 }, { width: 5, fg: 'green' }]} rows={[['Screen', 'ready']]} leader="." />,
    );
    const table = getByRole('table', { name: 'Status' });
    expect(table.className).toContain('vtx-table');
    expect(container.querySelector('.vtx-table-leader')!.textContent).toBe('..........');
    expect(container.querySelectorAll('td')[1]!.className).toContain('vtx-fg-2');
  });
});

describe('Divider', () => {
  it('is a separator, on a screen and on its own', () => {
    const screen = onScreen(<Divider row={22} col={0} width={40} thickness="thick" />);
    expect(screen.getByRole('separator').style.gridRow).toBe('23 / span 1');
    expect(screen.container.querySelectorAll('.vtx-layer .vtx-cell')).toHaveLength(40);
    screen.unmount();
    const alone = render(<Divider disjoint fg="red" />);
    const line = alone.getByRole('separator');
    expect(line.tagName).toBe('HR');
    expect(line.className).toContain('vtx-divider-disjoint');
    expect(line.className).toContain('vtx-fg-1');
  });
});

describe('TextArea', () => {
  it('wraps the text over its lines on a screen', () => {
    const { getByRole, container } = onScreen(<TextArea label="Message" width={5} rows={3} row={8} col={2} defaultValue="HELLO WORLD" />);
    const textarea = getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    expect(textarea.className).toBe('vtx-field-input');
    expect(textarea.maxLength).toBe(15);
    expect(layerText(container)).toBe('HELLO WORLD....');
    expect(textarea.closest<HTMLElement>('.vtx-field-on-screen')!.style.gridRow).toBe('9 / span 3');
  });

  it('turns pasted line breaks into spaces and keeps the size', () => {
    const onChange = vi.fn();
    const { getByRole } = render(<TextArea label="Message" width={4} rows={2} onChange={onChange} />);
    fireEvent.change(getByRole('textbox'), { target: { value: 'AB\nCD\r\nEFGHIJ' } });
    expect(onChange).toHaveBeenLastCalledWith('AB CD EF');
  });

  it('moves the caret by one line of the zone with the arrow keys on a screen', () => {
    const { getByRole } = onScreen(<TextArea label="Message" width={5} rows={3} defaultValue="HELLO WORLD" />);
    const textarea = getByRole('textbox') as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(2, 2);
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    expect(textarea.selectionStart).toBe(7);
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    expect(textarea.selectionStart).toBe(11);
    fireEvent.keyDown(textarea, { key: 'ArrowUp' });
    expect(textarea.selectionStart).toBe(6);
  });

  it('calls onSubmit on Enter, or leaves Enter to FunctionKeys', () => {
    const onSubmit = vi.fn();
    const alone = render(<TextArea label="Message" width={10} rows={2} defaultValue="Hi" onSubmit={onSubmit} />);
    fireEvent.keyDown(alone.getByRole('textbox'), { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledWith('Hi');
    alone.unmount();

    const onKey = vi.fn();
    const { getByRole } = render(
      <>
        <Screen page={page}>
          <TextArea label="Message" width={10} rows={2} row={5} col={2} />
        </Screen>
        <FunctionKeys shortcuts onKey={onKey} />
      </>,
    );
    act(() => {
      getByRole('textbox').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(onKey.mock.calls).toEqual([['send']]);
  });
});
