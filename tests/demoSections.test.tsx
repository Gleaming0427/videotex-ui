// @vitest-environment jsdom
// The sections of the demo page: every component on its own, and how to get started.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Gallery } from '../demo/Gallery';
import { GetStarted } from '../demo/GetStarted';
import { INSTALL, REPOSITORY } from '../demo/links';

afterEach(cleanup);

describe('demo: components on their own', () => {
  it('shows the 13 components that are not the screen, each linked to its documentation', () => {
    const { getAllByRole } = render(<Gallery />);
    const names = getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(names).toEqual([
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
      'FunctionKeys',
    ]);
    for (const heading of getAllByRole('heading', { level: 3 })) {
      expect(heading.querySelector('a')!.getAttribute('href')!.startsWith(`${REPOSITORY}#`)).toBe(true);
    }
  });

  it('lets the visitor try them', () => {
    const { getByRole, getByLabelText, getByText } = render(<Gallery />);
    fireEvent.change(getByLabelText('Value'), { target: { value: '80' } });
    expect(getByRole('progressbar', { name: 'Download' }).getAttribute('aria-valuenow')).toBe('80');
    fireEvent.click(getByRole('button', { name: '2 Weather' }));
    expect(getByText('Weather chosen.')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Next next page' }));
    expect(getByText('Next pressed.')).toBeTruthy();
  });
});

describe('demo: get started', () => {
  it('copies the install command and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { getByRole, getAllByRole } = render(<GetStarted />);
    await act(async () => {
      fireEvent.click(getByRole('button', { name: 'Copy the npm command' }));
    });
    expect(writeText).toHaveBeenCalledWith(INSTALL);
    expect(getAllByRole('status').some((status) => status.textContent === 'Copied.')).toBe(true);
  });

  it('shows an example that imports from the package', () => {
    const { container } = render(<GetStarted />);
    expect(container.querySelector('pre')!.textContent).toContain("from 'videotex-ui'");
  });
});
