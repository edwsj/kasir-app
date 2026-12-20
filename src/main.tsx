import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initPrinter } from './features/printer/printerService';
import './index.css';
import { keepScreenAwake, requestPersistentStorage } from './lib/device';
import { registerServiceWorker } from './lib/pwa';

registerServiceWorker();
void requestPersistentStorage();
keepScreenAwake();
void initPrinter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
