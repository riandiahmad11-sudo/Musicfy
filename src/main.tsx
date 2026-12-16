import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ApkAuthBridge } from './components/ApkAuthBridge.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const configuredApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
if (configuredApiBase && typeof window !== 'undefined' && typeof window.fetch === 'function') {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return nativeFetch(`${configuredApiBase}${input}`, init);
    }
    if (input instanceof Request) {
      try {
        const parsed = new URL(input.url);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
          return nativeFetch(`${configuredApiBase}${parsed.pathname}${parsed.search}`, init);
        }
      } catch {
        // ignore URL parse error
      }
    }
    return nativeFetch(input, init);
  };
}

const isApkAuthMode =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('apk_auth') === '1';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>{isApkAuthMode ? <ApkAuthBridge /> : <App />}</ErrorBoundary>
  </StrictMode>
);
