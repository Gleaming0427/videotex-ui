// The demo must move between pages with Next, Back and Index (step 5).
import { describe, expect, it } from 'vitest';
import { pageToText } from '../src/core/page';
import { FUNCTION_KEY_LABELS } from '../src/core/keys';
import { buildPage, hintsFor, INITIAL_STATE, reduce, SEQUENCE, statusRight, type DemoAction, type DemoState } from '../demo/pages';

const run = (...actions: DemoAction[]): DemoState => actions.reduce(reduce, INITIAL_STATE);
const key = (name: Extract<DemoAction, { type: 'key' }>['key']): DemoAction => ({ type: 'key', key: name });
const input = (value: string): DemoAction => ({ type: 'input', value });

describe('demo navigation', () => {
  it('turns the pages with Next and Back, and stops at both ends', () => {
    expect(run(key('next')).page).toBe('components');
    expect(run(key('next'), key('next'), key('back')).page).toBe('components');
    const last = run(...SEQUENCE.map(() => key('next')));
    expect(last.page).toBe('messages');
    expect(last.message).toBe('Last page');
    expect(run(key('back')).message).toBe('First page');
  });

  it('goes back to the main menu with Index', () => {
    expect(run(key('next'), key('next'), key('index')).page).toBe('home');
  });

  it('opens a menu entry with a number and Send, or from the menu', () => {
    expect(run(input('3'), key('send')).page).toBe('palette');
    expect(run(input('9'), key('send')).message).toBe('Type 1 to 5');
    expect(run(key('send')).message).toBe('Type 1 to 5');
    expect(run(input('5'), key('send')).page).toBe('messages');
    expect(run({ type: 'open', index: 0 }).page).toBe('components');
  });

  it('edits the entry with Correction and Cancel', () => {
    expect(run(input('2'), key('correction')).choice).toBe('');
    expect(run(input('2'), key('cancel')).choice).toBe('');
    expect(run(key('next'), input('2')).choice).toBe('');
  });

  it('returns from the guide to the page it was opened from', () => {
    const inGuide = run(key('next'), key('next'), key('guide'));
    expect(inGuide.page).toBe('guide');
    expect(reduce(inGuide, key('back')).page).toBe('mosaics');
  });

  it('opens the converted picture as a side trip', () => {
    const picture = run(key('next'), { type: 'picture' });
    expect(picture.page).toBe('picture');
    expect(reduce(picture, key('next')).message).toBe('Press Back');
    expect(reduce(picture, key('back')).page).toBe('components');
    const guide = reduce(picture, key('guide'));
    expect(reduce(guide, key('back')).page).toBe('components');
  });

  it('draws the page again with Repeat', () => {
    expect(run(key('repeat')).replay).toBe(1);
  });

  it('numbers the content pages on the service row', () => {
    expect(statusRight('home')).toBe('0.00 F/min');
    expect(statusRight('components')).toBe('1/5');
    expect(statusRight('messages')).toBe('5/5');
    expect(statusRight('guide')).toBe('');
  });

  it('sends a message in steps, then lists it, newest first', () => {
    const draft = (value: string): DemoAction => ({ type: 'draft', value });
    const progress: DemoAction = { type: 'progress' };
    const onPage = run(input('5'), key('send'));
    expect(reduce(onPage, key('send')).message).toBe('Type a message');
    const sending = [draft('Hello'), key('send')].reduce(reduce, onPage);
    expect([sending.sending, sending.progress, sending.message]).toEqual([true, 0, 'Sending']);
    // While sending, the message cannot change.
    expect(reduce(sending, draft('Bye')).draft).toBe('Hello');
    expect(reduce(sending, key('cancel')).draft).toBe('Hello');
    const halfway = [progress, progress, progress, progress, progress].reduce(reduce, sending);
    expect(halfway.progress).toBe(50);
    const done = Array.from({ length: 5 }, () => progress).reduce(reduce, halfway);
    expect([done.sending, done.progress, done.draft, done.message]).toEqual([false, 100, '', 'Message sent']);
    expect(done.sent).toEqual(['Hello']);
    const second = [draft('Again'), key('send'), ...Array.from({ length: 10 }, () => progress)].reduce(reduce, done);
    expect(second.sent).toEqual(['Again', 'Hello']);
  });

  it('edits the message with Correction and Cancel on the messages page', () => {
    const typed = reduce(run(input('5'), key('send')), { type: 'draft', value: 'Héllo' });
    expect(reduce(typed, key('correction')).draft).toBe('Héll');
    expect(reduce(typed, key('cancel')).draft).toBe('');
  });

  it('gives the content pages four key hints that fit on the screen, in both languages', () => {
    for (const page of [...SEQUENCE, 'guide', 'picture'] as const) {
      const hints = hintsFor(page);
      expect(hints).toHaveLength(page === 'home' ? 0 : 4);
      for (const [name, text, , col] of hints) {
        for (const labels of [FUNCTION_KEY_LABELS.en, FUNCTION_KEY_LABELS.fr]) {
          const width = ` ${labels[name]}  ${text}`.length;
          // Two hints share a row: the first ends before column 21, the second within the screen.
          expect(col + width).toBeLessThanOrEqual(col === 2 ? 21 : 40);
        }
      }
    }
  });

  it('builds every background within the 40 × 25 grid', () => {
    for (const page of [...SEQUENCE, 'guide', 'picture'] as const) {
      const lines = pageToText(buildPage(page)).split('\n');
      expect(lines).toHaveLength(25);
      expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(40);
    }
  });
});
