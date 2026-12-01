import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App';
import './styles/tokens.css';
import './styles/base.css';
import './styles/animations.css';

const rootEl = document.getElementById('root');
const prerenderedPath = rootEl?.getAttribute('data-prerender-path');
const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
const appTree = (
  <StrictMode>
    <App />
  </StrictMode>
);

if (rootEl?.hasChildNodes() && prerenderedPath === '/' && currentPath === '/') {
  hydrateRoot(rootEl, appTree);
} else if (rootEl) {
  createRoot(rootEl).render(appTree);
}
