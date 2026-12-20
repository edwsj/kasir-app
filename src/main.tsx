import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initPrinter } from './features/printer/printerService';
import './index.css';
import { keepScreenAwake, requestPersistentStorage } from './lib/device';
import { handleNativeBack } from './lib/nativeApp';
import { registerServiceWorker } from './lib/pwa';
import { showRestartMessage } from './lib/restart';

registerServiceWorker();
handleNativeBack();
void requestPersistentStorage();
keepScreenAwake();
void initPrinter();
showRestartMessage();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
