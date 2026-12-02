import { useEffect, useState } from 'react';
import { REPOSITORY, REPOSITORY_API } from './links';

const CACHE_KEY = 'videotex-ui:github-stars';
/** The count is asked once an hour at most: GitHub allows 60 requests an hour without an account. */
const MAX_AGE = 60 * 60 * 1000;

function cachedStars(): number | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { count?: unknown; at?: unknown } | null;
    if (saved && typeof saved.count === 'number' && typeof saved.at === 'number' && Date.now() - saved.at < MAX_AGE) {
      return saved.count;
    }
  } catch {
    // No storage (private browsing, blocked): ask GitHub.
  }
  return null;
}

const format = new Intl.NumberFormat('en', { notation: 'compact' });

/** A link to the repository with its number of stars, read from the GitHub API. Without an answer, a plain link. */
export function GitHubStars() {
  const [stars, setStars] = useState<number | null>(cachedStars);

  useEffect(() => {
    if (stars !== null || typeof fetch !== 'function') return;
    const controller = new AbortController();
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
        // Offline, blocked or over the limit: the link stays, without a number.
      });
    return () => controller.abort();
  }, [stars]);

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
