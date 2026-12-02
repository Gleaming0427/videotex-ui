// React pages as Videotex streams, on a server: no DOM, no effects.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Page } from '../core/page';
import { encodeVideotex } from '../core/videotex';
import { CollectorContext, composeLayers, type ScreenCollector, type ScreenLayer, type VideotexField } from '../react/cells';

/** A page drawn from React, with its input zones in reading order. */
export interface RenderedPage {
  readonly page: Page;
  readonly fields: readonly VideotexField[];
}

/**
 * Draws a React tree holding one `Screen` as the page a Minitel would show: the Screen's page with the
 * cells of the components on it (Title, Menu, InputField…), in the order they render. Input zones come
 * with it, for `VideotexSession`. Runs anywhere React renders to a string, without a DOM.
 */
export function renderToPage(element: ReactNode): RenderedPage {
  const found: { page: Page | null; screens: number } = { page: null, screens: 0 };
  const layers = new Map<string, ScreenLayer>();
  const fields = new Map<string, VideotexField>();
  const collector: ScreenCollector = {
    page(shown) {
      found.screens++;
      found.page = shown;
    },
    layer(id, layer) {
      layers.set(id, layer);
    },
    field(field) {
      fields.set(`${field.top}:${field.left}`, field);
    },
  };
  renderToStaticMarkup(<CollectorContext.Provider value={collector}>{element}</CollectorContext.Provider>);
  const { page, screens } = found;
  if (screens === 0 || !page) throw new Error('renderToPage needs a Screen in the tree.');
  if (screens > 1) throw new Error('renderToPage draws one Screen; this tree has several.');
  const sorted = [...fields.values()].sort((a, b) => a.top - b.top || a.left - b.left);
  const names = new Set<string>();
  for (const { name } of sorted) {
    if (names.has(name)) throw new Error(`Two input zones are named "${name}": give each a different name.`);
    names.add(name);
  }
  return { page: composeLayers(page, layers.values()), fields: sorted };
}

/** The bytes a Minitel needs to show a React tree holding one `Screen`: `encodeVideotex(renderToPage(…).page)`. */
export function renderToVideotex(element: ReactNode): Uint8Array {
  return encodeVideotex(renderToPage(element).page);
}
