import '@fontsource/dm-serif-display/400.css';
import '@fontsource-variable/figtree/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Router } from 'wouter';
import '../ui/tokens.css';
import '../ui/base.css';
import { useAppLocation } from '../ui/history';
import { ToastProvider } from '../ui/Toast';
import { App } from './App';
import './install';
import { loadFor } from './parts';

loadFor(window.location.pathname);

createRoot(document.getElementById('root')!, {
  // Nothing of Fofa is left on the screen then. index.html says so.
  onUncaughtError(error) {
    window.reportError(error);
    window.fofaStopped?.();
  },
}).render(
  <StrictMode>
    <Router hook={useAppLocation}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </Router>
  </StrictMode>,
);
