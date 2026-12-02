import { useEffect, useState } from 'react';
import { REPOSITORY, REPOSITORY_API } from './links';

const CACHE_KEY = 'videotex-ui:github-stars';
/**
 * The count is asked again after 5 minutes: at most 12 requests an hour for a visitor, while GitHub allows 60
 * an hour without an account (per IP address, which people on one network share).
 */
export const STARS_MAX_AGE = 5 * 60 * 1000;

interface SavedStars {
  readonly count: number;
  readonly at: number;
}

function savedStars(): SavedStars | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { count?: unknown; at?: unknown } | null;
    if (saved && typeof saved.count === 'number' && typeof saved.at === 'number') return { count: saved.count, at: saved.at };
  } catch {
    // No storage (private browsing, blocked): ask GitHub.
  }
  return null;
}

const format = new Intl.NumberFormat('en', { notation: 'compact' });

/**
 * A link to the repository with its number of stars, read from the GitHub API, then again every 5 minutes while
 * the page is visible and when it comes back into view. Without an answer, a plain link.
 */
export function GitHubStars() {
  // The last count known shows at once, even when it is about to be asked again.
  const [stars, setStars] = useState<number | null>(() => savedStars()?.count ?? null);

  useEffect(() => {
    if (typeof fetch !== 'function') return;
    let request: AbortController | null = null;
    const refresh = () => {
      const saved = savedStars();
      // A few seconds of margin, so that the 5-minute timer finds the count old enough.
      if (saved && Date.now() - saved.at < STARS_MAX_AGE - 10_000) {
        setStars(saved.count);
        return;
      }
      if (request) return;
      const controller = new AbortController();
      request = controller;
      fetch(REPOSITORY_API, { signal: controller.signal, headers: { Accept: 'application/vnd.github+json' } })
        .then((response) => (response.ok ? (response.json() as Promise<{ stargazers_count?: unknown }>) : null))
        .then((data) => {
          const count = data?.stargazers_count;
          if (typeof count !== 'number') return;
          setStars(count);
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ count, at: Date.now() }));
          } catch {
            // Nothing to keep it in: it is asked again next time.
          }
        })
        .catch(() => {
          // Offline, blocked or over the limit: the link stays, with the last count known if any.
        })
        .finally(() => {
          if (request === controller) request = null;
        });
    };
    const whenVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    const timer = setInterval(whenVisible, STARS_MAX_AGE);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', whenVisible);
      request?.abort();
    };
  }, []);

  return (
    <a className="demo-stars" href={REPOSITORY}>
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M8 .8l2.2 4.6 5 .6-3.7 3.5.9 5L8 12.1l-4.4 2.4.9-5L.8 6l5-.6z" />
      </svg>
      Star on GitHub
      {stars !== null && (
        <>
          {' '}
          <span className="demo-stars-count">
            {format.format(stars)}{' '}
            <span className="vtx-sr-only">{stars === 1 ? 'star' : 'stars'}</span>
          </span>
        </>
      )}
    </a>
  );
}
