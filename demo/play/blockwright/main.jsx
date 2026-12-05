// Blockwright on the demo site: the game in examples/blockwright, unchanged. On this site it runs with the
// library of this repository: vite.config.ts points the "videotex-ui" imports at src/.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'videotex-ui/styles.css';
import { App } from '../../../examples/blockwright/src/App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
