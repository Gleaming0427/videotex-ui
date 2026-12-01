// Backgrounds of a fictional Videotex service, and how the function keys move between pages.
// Titles, the status row, the menu and the input field are components placed on the screen (see App).
import {
  bitmapToMasks,
  COLOR_NAMES,
  DEFAULT_SHORTCUTS,
  FUNCTION_KEY_LABELS,
  FUNCTION_KEYS,
  PageBuilder,
  SIXEL_FULL,
  type ColorName,
  type FunctionKeyName,
  type Page,
} from '../src';

/** Pages reached with Next and Back. The home page lists the other five, numbered 1 to 5. */
export const SEQUENCE = ['home', 'components', 'mosaics', 'palette', 'keys', 'messages'] as const;
export type PageName = (typeof SEQUENCE)[number] | 'guide' | 'picture';

export const TITLES: Readonly<Record<PageName, string>> = {
  home: 'VIDEOTEX UI',
  components: 'COMPONENTS',
  mosaics: 'MOSAICS',
  palette: '8-COLOR PALETTE',
  keys: 'FUNCTION KEYS',
  messages: 'MESSAGES',
  guide: 'GUIDE',
  picture: 'YOUR PICTURE',
};

export const MENU_ITEMS = ['Components', 'Mosaics', '8-color palette', 'Function keys', 'Messages'];

/** Listed on the components page. */
export const COMPONENT_NAMES = [
  'Screen',
  'FunctionKeys',
  'Title',
  'BigText',
  'StatusRow',
  'KeyHint',
  'Menu',
  'InputField',
  'TextArea',
  'Table',
  'ProgressBar',
  'Frame',
  'Divider',
  'Mosaic',
];

/** Messages kept on the messages page, newest first. */
export const SENT_LIMIT = 5;
/** Progress added at each step of the fake sending, in percent. */
export const SENDING_STEP = 10;

export interface DemoState {
  readonly page: PageName;
  /** Page to return to when leaving the guide. */
  readonly from: PageName;
  /** Number typed on the home page. */
  readonly choice: string;
  /** Short message on the service row. */
  readonly message: string;
  /** Bumped by Repeat to draw the page again. */
  readonly replay: number;
  /** Message typed on the messages page. */
  readonly draft: string;
  /** Messages sent, newest first. */
  readonly sent: readonly string[];
  /** Progress of the message being sent, in percent; 100 once it is sent. */
  readonly progress: number;
  readonly sending: boolean;
}

export type DemoAction =
  | { readonly type: 'key'; readonly key: FunctionKeyName }
  | { readonly type: 'input'; readonly value: string }
  | { readonly type: 'open'; readonly index: number }
  /** Shows the picture made with the converter. */
  | { readonly type: 'picture' }
  /** The message typed on the messages page. */
  | { readonly type: 'draft'; readonly value: string }
  /** One step of the sending of the message. */
  | { readonly type: 'progress' };

export const INITIAL_STATE: DemoState = {
  page: 'home',
  from: 'home',
  choice: '',
  message: '',
  replay: 0,
  draft: '',
  sent: [],
  progress: 0,
  sending: false,
};

export function reduce(state: DemoState, action: DemoAction): DemoState {
  // The guide and the picture page are side trips: Back returns to the page they were opened from.
  const isSideTrip = (page: PageName) => page === 'guide' || page === 'picture';
  const go = (page: PageName): DemoState => ({
    ...state,
    page,
    from: isSideTrip(page) && !isSideTrip(state.page) ? state.page : state.from,
    choice: '',
    message: '',
  });
  const say = (message: string): DemoState => ({ ...state, message });

  if (action.type === 'input') {
    return state.page === 'home' ? { ...state, choice: action.value, message: '' } : state;
  }
  if (action.type === 'draft') {
    return state.sending ? state : { ...state, draft: action.value, message: '' };
  }
  if (action.type === 'progress') {
    if (!state.sending) return state;
    const progress = Math.min(100, state.progress + SENDING_STEP);
    if (progress < 100) return { ...state, progress };
    return {
      ...state,
      progress,
      sending: false,
      sent: [state.draft, ...state.sent].slice(0, SENT_LIMIT),
      draft: '',
      message: 'Message sent',
    };
  }
  if (action.type === 'picture') return go('picture');
  if (action.type === 'open') {
    const target = SEQUENCE[action.index + 1];
    return target ? go(target) : state;
  }
  const position = SEQUENCE.indexOf(state.page as (typeof SEQUENCE)[number]);
  const sideTrip = isSideTrip(state.page);
  switch (action.key) {
    case 'index':
      return go('home');
    case 'guide':
      return state.page === 'guide' ? state : go('guide');
    case 'next':
      if (sideTrip) return say('Press Back');
      return position < SEQUENCE.length - 1 ? go(SEQUENCE[position + 1]!) : say('Last page');
    case 'back':
      if (sideTrip) return go(state.from);
      return position > 0 ? go(SEQUENCE[position - 1]!) : say('First page');
    case 'repeat':
      return { ...state, message: '', replay: state.replay + 1 };
    case 'cancel':
      if (state.page === 'messages') return state.sending ? state : { ...state, draft: '', message: '' };
      return { ...state, choice: '', message: '' };
    case 'correction':
      if (state.page === 'messages') return state.sending ? state : { ...state, draft: [...state.draft].slice(0, -1).join(''), message: '' };
      return { ...state, choice: state.choice.slice(0, -1), message: '' };
    case 'send': {
      if (state.page === 'messages') {
        if (state.sending) return state;
        if (state.draft.trim() === '') return say('Type a message');
        return { ...state, sending: true, progress: 0, message: 'Sending' };
      }
      if (state.page !== 'home') return say('Nothing to send');
      const target = SEQUENCE[Number(state.choice)];
      return state.choice !== '' && target && target !== 'home' ? go(target) : say(`Type 1 to ${SEQUENCE.length - 1}`);
    }
  }
}

/** Text on the right of the service row. */
export function statusRight(page: PageName): string {
  const position = SEQUENCE.indexOf(page as (typeof SEQUENCE)[number]);
  if (page === 'home') return '0.00 F/min';
  return position > 0 ? `${position}/${SEQUENCE.length - 1}` : '';
}

export function buildPage(page: PageName): Page {
  switch (page) {
    case 'home':
      return homePage();
    case 'components':
      return contentPage().build();
    case 'mosaics':
      return mosaicsPage();
    case 'palette':
      return palettePage();
    case 'keys':
      return contentPage().build();
    case 'messages':
      return messagesPage();
    case 'guide':
      return guidePage();
    case 'picture':
      return contentPage().build();
  }
}

// Shared parts

/** Blue title band (rows 1 to 3). The line and the key hints below row 21 are components (see Service). */
function contentPage(): PageBuilder {
  const b = new PageBuilder();
  b.fill(1, 0, 3, 40, { bg: 'blue' });
  return b;
}

/** Key hints of rows 23 and 24: key, what it does, row, column. */
export type Hint = readonly [FunctionKeyName, string, number, number];

/**
 * Two hints per row, the second at column 21: room for the French names of the keys as well
 * (' Annulation  clear' ends at column 38).
 */
export function hintsFor(page: PageName): readonly Hint[] {
  if (page === 'home') return [];
  if (page === 'messages') {
    return [
      ['send', 'send', 23, 2],
      ['correction', 'erase', 23, 21],
      ['index', 'menu', 24, 2],
      ['cancel', 'clear', 24, 21],
    ];
  }
  return [
    ['next', 'next page', 23, 2],
    ['back', 'previous', 23, 21],
    ['index', 'menu', 24, 2],
    ['guide', 'help', 24, 21],
  ];
}

// Home

const WIDTH = 80; // 40 cells × 2 sixels

/** Sky on 5 rows from `top` with a setting sun, then sea on 3 rows with its reflection. */
function drawSunset(b: PageBuilder, top = 6): void {
  const sky: ColorName[] = ['blue', 'magenta', 'magenta', 'red', 'red'];
  const horizon = sky.length * 3; // sixel row where the sea starts
  const sun = (x: number, y: number) => {
    const dx = (x + 0.5 - WIDTH / 2) / 1.1;
    const dy = y + 0.5 - horizon;
    const inside = dx * dx + dy * dy < 12 * 12;
    const cut = y >= 9 && y % 3 === 0; // stripes across the lower half
    return inside && !cut;
  };
  const skyBitmap = Array.from({ length: horizon }, (_, y) => Array.from({ length: WIDTH }, (_, x) => sun(x, y)));
  bitmapToMasks(skyBitmap).forEach((masks, i) => {
    b.moveTo(top + i, 0).mosaic(masks, { fg: 'yellow', bg: sky[i] });
  });

  const reflection = (x: number, y: number) => {
    const half = 13 - y * 1.4;
    const dash = (x + y * 3) % 6 < 4;
    return y === 0 || (y % 2 === 0 && Math.abs(x + 0.5 - WIDTH / 2) < half && dash);
  };
  const seaBitmap = Array.from({ length: 9 }, (_, y) => Array.from({ length: WIDTH }, (_, x) => reflection(x, y)));
  bitmapToMasks(seaBitmap).forEach((masks, i) => {
    b.moveTo(top + 5 + i, 0).mosaic(masks, { fg: 'cyan', bg: 'blue' });
  });
}

function homePage(): Page {
  const b = new PageBuilder();
  b.fill(1, 0, 4, 40, { bg: 'blue' });
  b.moveTo(4, 2).print('A UI kit for the web', { bg: 'blue' });
  b.moveTo(2, 32).print('40x25', { fg: 'cyan', bg: 'blue' });

  drawSunset(b);

  b.moveTo(18, 30);
  COLOR_NAMES.forEach((name, i) => {
    if (i === 4) b.moveTo(20, 30);
    b.mosaic([SIXEL_FULL, SIXEL_FULL], { fg: name });
  });
  b.moveTo(19, 30).mosaic(Array(8).fill(0b001111), { fg: 'white', underline: true });

  // The input field itself sits at column 15 (InputField).
  b.moveTo(23, 2).print('Your choice: ');
  b.moveTo(23, 16).print('  then ').print(' Send ', { inverse: true, fg: 'green' });

  b.moveTo(24, 2).print(' Guide ', { inverse: true }).print(' help     ', { fg: 'cyan' });
  b.print('Fictional service', { fg: 'green', underline: true });

  return b.build();
}

// Content pages

function mosaicsPage(): Page {
  const b = contentPage();
  b.moveTo(5, 2).print('64 characters of 2 x 3 sixels:');
  for (let row = 0; row < 4; row++) {
    b.moveTo(7 + row * 2, 4);
    for (let i = 0; i < 16; i++) b.mosaic(row * 16 + i, { fg: 'cyan' }).print(' ');
  }
  b.moveTo(16, 2).print('Disjoint mode (underline attribute):');
  b.moveTo(18, 4);
  for (let i = 48; i < 64; i++) b.mosaic(i, { fg: 'yellow', underline: true }).print(' ');
  b.moveTo(20, 2).print('Draw them from bitmaps: bitmapToMasks', { fg: 'green' });
  return b.build();
}

function palettePage(): Page {
  const b = contentPage();
  COLOR_NAMES.forEach((name, i) => {
    const row = 5 + i * 2;
    b.moveTo(row, 3).mosaic(Array(4).fill(SIXEL_FULL), { fg: name });
    b.moveTo(row, 9).print(name, { fg: name === 'black' ? 'white' : name });
    b.moveTo(row, 20).print(`code ${i}`, { fg: 'cyan' });
  });
  b.moveTo(21, 2).print('Switch the palette for the 8 greys', { fg: 'green' });
  return b.build();
}

const SHORT_KEY_NAMES: Readonly<Record<string, string>> = {
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Escape: 'Esc',
  Backspace: 'Bksp',
};

/** Rows of the table on the function keys page: name, name on a Minitel, keyboard shortcut. */
export function keyRows(): string[][] {
  return FUNCTION_KEYS.map((key) => {
    const shortcut = DEFAULT_SHORTCUTS[key];
    return [FUNCTION_KEY_LABELS.en[key], FUNCTION_KEY_LABELS.fr[key], SHORT_KEY_NAMES[shortcut] ?? shortcut];
  });
}

/** Title band on rows 1 to 4, for the big text. The text area, the bar and the table are components. */
function messagesPage(): Page {
  const b = new PageBuilder();
  b.fill(1, 0, 4, 40, { bg: 'blue' });
  b.moveTo(6, 2).print('Your message, then ').print(' Send ', { inverse: true, fg: 'green' });
  return b.build();
}

/** The text sits inside a Frame (rows 5 to 18, columns 1 to 38). */
function guidePage(): Page {
  const b = contentPage();
  b.moveTo(7, 3).print(
    [
      'A fictional Videotex service.',
      '',
      'Main menu: type 1 to 5 then Send,',
      'or pick an entry.',
      'Next and Back turn the pages.',
      'Index: back to the main menu.',
      'Repeat draws the page again.',
      'Correction erases a digit,',
      'Cancel clears the entry.',
    ].join('\n'),
  );
  b.moveTo(20, 3).print('Press Back to leave this page.', { fg: 'yellow' });
  return b.build();
}

// The two-mode section (TwoModes)

/**
 * Background of the small service in Videotex mode. Title, frames, menu and input field are the same
 * components as in web mode, placed on the screen: title at rows 2 and 3, frames at rows 6 to 13.
 */
export function servicePage(): Page {
  const b = new PageBuilder();
  b.fill(1, 0, 4, 40, { bg: 'blue' });
  b.moveTo(4, 2).print('Same components, on a screen', { bg: 'blue' });
  b.moveTo(2, 32).print('40x25', { fg: 'cyan', bg: 'blue' });
  b.moveTo(8, 23).print('Your name:', { fg: 'cyan' });
  b.moveTo(12, 23).print('then ').print(' Send ', { inverse: true, fg: 'green' });
  drawSunset(b, 15);
  b.moveTo(24, 2).print('Fictional service', { fg: 'green', underline: true });
  return b.build();
}
