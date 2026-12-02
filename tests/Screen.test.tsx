// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageBuilder } from '../src/core/builder';
import { SIXEL_FULL } from '../src/core/mosaic';
import { Screen } from '../src/react/Screen';

afterEach(cleanup);

const page = new PageBuilder()
  .moveTo(3, 2)
  .print('HELLO', { fg: 'yellow', size: 'double-size' })
  .moveTo(5, 2)
  .print('Choice', { inverse: true, blink: true })
  .moveTo(7, 0)
  .mosaic([SIXEL_FULL, 0, 1], { fg: 'cyan', underline: true })
  .build();

describe('Screen', () => {
  it('draws 1000 cells and hides them from assistive technologies', () => {
    const { container } = render(<Screen page={page} scale={2} />);
    expect(container.querySelectorAll('.vtx-cell')).toHaveLength(1000);
    expect(container.querySelector('.vtx-grid')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws the dots in a hidden canvas with renderer="canvas", and keeps the text for screen readers', () => {
    // jsdom has no 2D canvas: the screen must still render.
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { container, getByText } = render(<Screen page={page} renderer="canvas" />);
    const canvas = container.querySelector('canvas.vtx-canvas');
    expect(canvas?.getAttribute('aria-hidden')).toBe('true');
    expect([canvas?.getAttribute('width'), canvas?.getAttribute('height')]).toEqual(['320', '250']);
    expect(container.querySelector('.vtx-grid')).toBeNull();
    expect(getByText('Choice')).toBeTruthy();
    expect(getContext).toHaveBeenCalledWith('2d');
    getContext.mockRestore();
  });

  it('shows a cursor on its cell, in a hidden canvas of one cell, and only on the screen', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { container, rerender } = render(<Screen page={page} cursor={{ row: 5, col: 8 }} />);
    const cursor = container.querySelector<HTMLCanvasElement>('canvas.vtx-cursor')!;
    expect(cursor.getAttribute('aria-hidden')).toBe('true');
    expect([cursor.width, cursor.height]).toEqual([8, 10]);
    expect([cursor.style.getPropertyValue('--vtx-cursor-row'), cursor.style.getPropertyValue('--vtx-cursor-col')]).toEqual(['5', '8']);
    rerender(<Screen page={page} cursor={{ row: 25, col: 0 }} />);
    expect(container.querySelector('.vtx-cursor')).toBeNull();
    rerender(<Screen page={page} cursor={null} />);
    expect(container.querySelector('.vtx-cursor')).toBeNull();
    // With the canvas renderer, the cursor is drawn in the screen's own canvas.
    rerender(<Screen page={page} renderer="canvas" cursor={{ row: 5, col: 8 }} />);
    expect(container.querySelector('.vtx-cursor')).toBeNull();
    getContext.mockRestore();
  });

  it('exposes the text of the page and an accessible name', () => {
    const { getByRole, getByText } = render(<Screen page={page} aria-label="Home" />);
    expect(getByRole('figure', { name: 'Home' })).toBeTruthy();
    expect(getByText('HELLO')).toBeTruthy();
    expect(getByText('Choice')).toBeTruthy();
  });

  it('applies colors, inversion, blinking and double size', () => {
    const { container } = render(<Screen page={page} />);
    const cells = container.querySelectorAll('.vtx-cell');
    const title = cells[3 * 40 + 2]!;
    expect(title.classList.contains('vtx-anchor')).toBe(true);
    expect(title.querySelector('.vtx-glyph')?.className).toContain('vtx-double-size');
    expect(title.querySelector('.vtx-glyph')?.className).toContain('vtx-fg-3');
    const choice = cells[5 * 40 + 2]!;
    expect(choice.className).toContain('vtx-bg-7');
    expect(choice.querySelector('.vtx-glyph')?.className).toContain('vtx-fg-0');
    expect(choice.querySelector('.vtx-glyph')?.className).toContain('vtx-blink');
  });

  it('draws mosaics as background layers', () => {
    const { container } = render(<Screen page={page} />);
    const cells = container.querySelectorAll('.vtx-cell');
    const full = cells[7 * 40]!.querySelector<HTMLElement>('.vtx-glyph')!;
    expect(full.style.backgroundImage).toContain('linear-gradient');
    expect(cells[7 * 40 + 1]!.querySelector('.vtx-glyph')).toBeNull();
  });

  it('switches palette and effects with classes', () => {
    const { container } = render(<Screen page={page} palette="monochrome" crt blink={false} />);
    const root = container.querySelector('.vtx-screen')!;
    expect(root.className).toContain('vtx-palette-monochrome');
    expect(root.className).toContain('vtx-crt');
    expect(root.className).toContain('vtx-no-blink');
  });

  it('schedules a progressive display and reports its end', () => {
    vi.useFakeTimers();
    const onRevealEnd = vi.fn();
    const { container } = render(<Screen page={page} baud={1200} onRevealEnd={onRevealEnd} />);
    expect(container.querySelector('.vtx-screen')!.className).toContain('vtx-revealing');
    const delays = [...container.querySelectorAll<HTMLElement>('.vtx-cell')].map((c) => Number(c.dataset.vtxAt ?? NaN));
    expect(Math.max(...delays)).toBeGreaterThan(0);
    act(() => vi.advanceTimersByTime(Math.max(...delays) + 1));
    expect(onRevealEnd).toHaveBeenCalledOnce();
    expect(container.querySelector('.vtx-screen')!.className).not.toContain('vtx-revealing');
    vi.useRealTimers();
  });

  it('shows each cell when its time comes, from one frame loop', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    // At 1200 baud a character takes 8.33 ms: 30 characters last about a quarter of a second.
    const line = new PageBuilder().moveTo(5, 0).print('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123').build();
    const { container } = render(<Screen page={line} baud={1200} />);
    const cells = [...container.querySelectorAll<HTMLElement>('.vtx-grid > .vtx-cell')].slice(5 * 40, 5 * 40 + 30);
    const at = cells.map((cell) => Number(cell.dataset.vtxAt));
    expect(at.every((ms, i) => i === 0 || ms > at[i - 1]!)).toBe(true);
    expect(cells.some((cell) => cell.hasAttribute('data-vtx-shown'))).toBe(false);
    act(() => vi.advanceTimersByTime(120));
    // Shown at the frame after its time, never before.
    const shown = cells.map((cell) => cell.hasAttribute('data-vtx-shown'));
    expect(shown.every((on, i) => (on ? at[i]! <= 120 : at[i]! > 120 - 17))).toBe(true);
    expect(shown.filter(Boolean).length).toBeGreaterThan(5);
    expect(shown.filter(Boolean).length).toBeLessThan(30);
    expect(container.querySelector('.vtx-screen')!.className).toContain('vtx-revealing');
    act(() => vi.advanceTimersByTime(1000));
    expect(container.querySelector('.vtx-screen')!.className).not.toContain('vtx-revealing');
    expect(cells.every((cell) => !cell.hasAttribute('data-vtx-at'))).toBe(true);
    vi.useRealTimers();
  });

  it('redraws a new page object, unless revealKey stays the same', () => {
    vi.useFakeTimers();
    const other = new PageBuilder().print('OTHER').build();
    const isRevealing = (c: HTMLElement) => c.querySelector('.vtx-screen')!.className.includes('vtx-revealing');

    const plain = render(<Screen page={page} baud={1200} />);
    act(() => vi.advanceTimersByTime(20_000));
    plain.rerender(<Screen page={other} baud={1200} />);
    expect(isRevealing(plain.container)).toBe(true);
    plain.unmount();

    const keyed = render(<Screen page={page} baud={1200} revealKey="home" />);
    act(() => vi.advanceTimersByTime(20_000));
    keyed.rerender(<Screen page={other} baud={1200} revealKey="home" />);
    expect(isRevealing(keyed.container)).toBe(false);
    expect(keyed.getByText('OTHER')).toBeTruthy();
    keyed.rerender(<Screen page={other} baud={1200} revealKey="next" />);
    expect(isRevealing(keyed.container)).toBe(true);
    vi.useRealTimers();
  });
});
