import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { router } from './app/router';
import { initRealtimeSocket } from './core/realtime/socket';
import './index.css';

// Initialize real-time WebSocket connection to EC2 backend
initRealtimeSocket();

// Prevent accidental scroll-wheel or ArrowUp/Down value changes on all number inputs
if (typeof document !== 'undefined') {
  document.addEventListener(
    'wheel',
    () => {
      const active = document.activeElement as HTMLInputElement | null;
      if (active && active.tagName === 'INPUT' && active.type === 'number') {
        active.blur();
      }
    },
    { passive: true }
  );
  document.addEventListener('keydown', (e) => {
    const target = e.target as HTMLInputElement | null;
    if (
      target &&
      target.tagName === 'INPUT' &&
      target.type === 'number' &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown')
    ) {
      e.preventDefault();
    }
  });
}

const GOOGLE_CLIENT_ID =
  (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID ||
  '232128680969-40svrvaucn77qbq49oif07iqhvb2ru3e.apps.googleusercontent.com';

async function enableMocking() {
  const enableMocks = (import.meta as any).env?.VITE_ENABLE_MOCKS === 'true';
  if (!enableMocks || typeof window === 'undefined') {
    return;
  }
  try {
    const { worker } = await import('./mocks/browser');
    await worker.start({
      onUnhandledRequest: 'bypass',
      serviceWorker: {
        url: '/mockServiceWorker.js',
      },
    });
  } catch (err) {
    console.warn('MSW worker initialization warning:', err);
  }
}

enableMocking().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
        <RouterProvider router={router} />
      </GoogleOAuthProvider>
    </React.StrictMode>
  );
});
