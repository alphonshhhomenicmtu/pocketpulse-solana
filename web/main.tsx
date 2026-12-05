import { Buffer } from 'buffer';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Polyfill Buffer for @solana/web3.js browser execution.
const globalObj = globalThis as unknown as { Buffer?: typeof Buffer };
if (!globalObj.Buffer) {
  globalObj.Buffer = Buffer;
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
