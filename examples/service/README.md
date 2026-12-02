# videotex-ui service example

A Minitel service written with [videotex-ui](https://github.com/Gleaming0427/videotex-ui) and React, served over WebSocket with `videotex-ui/server`:

- a home page with a menu: type a number, then Envoi;
- a guestbook shared by everyone connected (kept in memory), with Suite and Retour between its pages;
- a form with two zones: what is typed is echoed, Suite goes to the next zone, Correction erases;
- the identification the Minitel sends back (PRO1 ENQROM), and a clock that sends only the digits that change.

```bash
npm install
npm start
```

Then connect a Minitel emulator to `ws://localhost:8080` (another port: `PORT=9000 npm start`). The videotex-ui demo has one under its screen: run it from your computer with `npm run dev` at the root of the repository, and enter the address. In our test with Chromium, a page from another site, such as the demo on GitHub Pages, could not open `ws://localhost`.

`videotex-ui/server` comes with the first version of videotex-ui after 0.2.0. Before it is on npm, install it from this repository: `npm run build` and `npm pack` at the root, then `npm install ../../videotex-ui-<version>.tgz` here.

The pages are in [pages.tsx](pages.tsx), the connection and the keys in [server.tsx](server.tsx).
