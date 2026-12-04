import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import tokensCss from '../styles/tokens.css?inline';
import overlayCss from '../styles/overlay.css?inline';
import { OverlayApp } from './OverlayApp.tsx';
import { ShadowRootContext } from './ShadowContext.tsx';

const HOST_ID = 'kco-overlay-host';

function mountOverlay(): void {
  if (document.getElementById(HOST_ID)) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
  document.documentElement.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = `${tokensCss}\n${overlayCss}`;
  shadowRoot.appendChild(styleEl);

  const appRoot = document.createElement('div');
  appRoot.id = 'kco-app-root';
  shadowRoot.appendChild(appRoot);

  createRoot(appRoot).render(
    <StrictMode>
      <ShadowRootContext.Provider value={shadowRoot}>
        <OverlayApp />
      </ShadowRootContext.Provider>
    </StrictMode>
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountOverlay, { once: true });
} else {
  mountOverlay();
}
