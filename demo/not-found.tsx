import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/styles/videotex.css';
import './demo.css';
import { NotFound } from './NotFound';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NotFound />
  </StrictMode>,
);
