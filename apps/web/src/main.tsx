import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { StartupError } from './StartupError';
import { ServicesContext } from './context';
import { followAppLinks } from './platform/appLinks';
import { isNative } from './platform/notifications';
import { ConfirmProvider } from './confirm';
import { createServices } from './services';
import { applyTheme } from './theme';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/heebo/wght.css';
import '@fontsource-variable/noto-serif-hebrew/wght.css';
import './styles.css';

// The native shell serves bundled files itself; a service worker there would only add stale-cache risk.
// An installed app resumed from the recent-apps list does not navigate, so the browser never looks for a
// new version on its own: ask when it comes back into view, and hourly while it stays open.
if (!isNative) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => void registration.update().catch(() => undefined); // Offline is the usual reason it fails.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      setInterval(check, 60 * 60_000);
    },
  });
}

if (isNative) followAppLinks();

applyTheme();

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
