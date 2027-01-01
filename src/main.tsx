import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Fonts ship with the app: the desktop window works offline and never contacts another host.
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import App from './App.tsx';
import { startSettings } from './settings';
import './index.css';
import './shell.css';

startSettings();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
