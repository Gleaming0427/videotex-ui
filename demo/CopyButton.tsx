import { useEffect, useState } from 'react';

export interface CopyButtonProps {
  /** What is copied. */
  readonly text: string;
  /** What it is, for screen readers: "Copy the install command". */
  readonly what: string;
}

/** Copies a command or some code, then says so for a moment. */
export function CopyButton({ text, what }: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <>
      <button
        type="button"
        className="demo-copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState('copied');
          } catch {
            setState('failed');
          }
        }}
      >
        {state === 'copied' ? 'Copied' : 'Copy'}{' '}
        <span className="vtx-sr-only">{what}</span>
      </button>
      <span className="vtx-sr-only" role="status">
        {state === 'copied' ? 'Copied.' : state === 'failed' ? 'Copy failed: select the text instead.' : ''}
      </span>
    </>
  );
}
