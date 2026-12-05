// @vitest-environment jsdom
// The sections of the demo page: every component on its own, and how to get started.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Gallery } from '../demo/Gallery';
import { Games, GAMES } from '../demo/Games';
import { GetStarted } from '../demo/GetStarted';
import { GitHubStars, STARS_MAX_AGE } from '../demo/GitHubStars';
import { INSTALL, REPOSITORY, REPOSITORY_API } from '../demo/links';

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

describe('demo: link to the repository with its stars', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('shows the number of stars GitHub gives, and keeps it for 5 minutes', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ stargazers_count: 1234 }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const { findByRole, unmount } = render(<GitHubStars />);
    const link = await findByRole('link', { name: 'Star on GitHub 1.2K stars' });
    expect(link.getAttribute('href')).toBe(REPOSITORY);
    expect(fetch).toHaveBeenCalledWith(REPOSITORY_API, expect.anything());
    unmount();
    // Again within 5 minutes: from the cache, without asking GitHub.
    const again = render(<GitHubStars />);
    expect(again.getByRole('link', { name: 'Star on GitHub 1.2K stars' })).toBeTruthy();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('asks again every 5 minutes while the page is open', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    let count = 13;
    const fetch = vi.fn(async () => new Response(JSON.stringify({ stargazers_count: count }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const { findByRole } = render(<GitHubStars />);
    await findByRole('link', { name: 'Star on GitHub 13 stars' });
    count = 14;
    act(() => vi.advanceTimersByTime(STARS_MAX_AGE - 60_000));
    expect(fetch).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(60_000));
    expect(await findByRole('link', { name: 'Star on GitHub 14 stars' })).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('stays a plain link when GitHub does not answer', async () => {
    const fetch = vi.fn(async () => new Response('{"message":"API rate limit exceeded"}', { status: 403 }));
    vi.stubGlobal('fetch', fetch);
    const { getByRole } = render(<GitHubStars />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(getByRole('link', { name: 'Star on GitHub' }).getAttribute('href')).toBe(REPOSITORY);
  });
});

describe('demo: games', () => {
  it('links each game to its page on the site, its source and StackBlitz', () => {
    const { getAllByRole, getByRole } = render(<Games />);
    expect(getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Pylon Duel', 'Blockwright']);
    for (const game of GAMES) {
      expect(getByRole('link', { name: `Play ${game.name}` }).getAttribute('href')).toBe(`play/${game.folder}/`);
    }
    const hrefs = getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toContain(`${REPOSITORY}/tree/main/examples/pylon-duel`);
    expect(hrefs).toContain('https://stackblitz.com/github/Gleaming0427/videotex-ui/tree/main/examples/blockwright');
  });

  it('builds each game page from its example folder, unchanged', () => {
    // jsdom gives import.meta.url an http address, so paths start from the repository, where Vitest runs.
    const file = (path: string) => join(process.cwd(), path);
    const config = readFileSync(file('vite.config.ts'), 'utf8');
    for (const game of GAMES) {
      const main = readFileSync(file(`demo/play/${game.folder}/main.jsx`), 'utf8');
      expect(main).toContain(`'../../../examples/${game.folder}/src/App.jsx'`);
      expect(existsSync(file(`examples/${game.folder}/src/App.jsx`))).toBe(true);
      expect(config).toContain(`page('play/${game.folder}/index.html')`);
    }
  });
});
