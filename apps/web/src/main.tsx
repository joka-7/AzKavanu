import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { StartupError } from './StartupError';
import { ServicesContext } from './context';
import { isNative } from './platform/notifications';
import { ConfirmProvider } from './confirm';
import { createServices } from './services';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/heebo/wght.css';
import '@fontsource-variable/noto-serif-hebrew/wght.css';
import './styles.css';

// The native shell serves bundled files itself; a service worker there would only add stale-cache risk.
if (!isNative) registerSW({ immediate: true });

const container = document.getElementById('root');
if (!container) throw new Error('index.html has no #root element');
const root = createRoot(container);

try {
  const services = await createServices();
  root.render(
    <StrictMode>
      <ServicesContext.Provider value={services}>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ServicesContext.Provider>
    </StrictMode>,
  );
} catch (err) {
  console.error('Az Kavanu could not start', err);
  root.render(<StartupError error={err} />);
}
