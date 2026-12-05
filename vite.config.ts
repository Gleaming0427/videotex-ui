// Demo application (npm run dev, npm run build:demo).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const page = (name: string) => fileURLToPath(new URL(`./demo/${name}`, import.meta.url));
const file = (path: string) => fileURLToPath(new URL(`./${path}`, import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * GitHub Pages serves 404.html at every missing address, however deep, so its relative paths would
 * point to the wrong folder. That page gets a <base> with the address of the site instead:
 * DEMO_BASE_PATH, given by the Pages workflow ("/videotex-ui", or "" at the root of a domain).
 * Without it (local builds), 404.html keeps relative paths and works at /404.html.
 */
function notFoundBase(basePath: string | undefined): Plugin {
  return {
    name: 'demo-not-found-base',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { path }) {
        if (basePath === undefined || path !== '/404.html') return html;
        return [{ tag: 'base', attrs: { href: `${basePath.replace(/\/+$/, '')}/` }, injectTo: 'head-prepend' }];
      },
    },
  };
}

export default defineConfig({
  root: 'demo',
  // Relative asset paths: the built demo works at any address, at the root of a domain or in a folder.
  base: './',
  plugins: [react(), notFoundBase(process.env.DEMO_BASE_PATH)],
  resolve: {
    // The games of examples/ import the published package. On the demo site (play/), they run with the
    // code of this repository instead, like the rest of the demo.
    alias: [
      { find: /^videotex-ui$/, replacement: file('src/index.ts') },
      { find: /^videotex-ui\/styles\.css$/, replacement: file('src/styles/videotex.css') },
    ],
    // One React for the whole page, even after `npm install` in a game's folder: a second copy, from
    // examples/<game>/node_modules, would break the hooks.
    dedupe: ['react', 'react-dom'],
  },
  // Shown in the footer of the demo.
  define: { __VIDEOTEX_UI_VERSION__: JSON.stringify(version) },
  build: {
    outDir: '../demo-dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        main: page('index.html'),
        notFound: page('404.html'),
        // The games, at play/pylon-duel/ and play/blockwright/.
        pylonDuel: page('play/pylon-duel/index.html'),
        blockwright: page('play/blockwright/index.html'),
      },
    },
  },
});
