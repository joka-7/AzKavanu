import { useState } from 'react';
import { saveFile } from './download';
import { defaultLocale, strings } from './i18n';
import { clearAi } from './platform/aiStore';
import { deleteLocalStore, dumpLocalStore } from './platform/idbStore';

/**
 * Shown instead of the app when it cannot start, so the person gets a way forward rather than a
 * blank page. The saved settings cannot be read here, so the language follows the device.
 */
export function StartupError({ error }: { error: unknown }) {
  const locale = defaultLocale();
  const t = strings[locale];
  const [problem, setProblem] = useState<string | null>(null);

  const saveCopy = async () => {
    try {
      const data = await dumpLocalStore();
      saveFile(JSON.stringify(data, null, 2), `kavanu-recovery-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  };

  const reset = async () => {
    if (!confirm(t.confirmStartupReset)) return;
    try {
      await deleteLocalStore();
      clearAi();
      location.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <main className="main" lang={locale} dir={locale === 'he' ? 'rtl' : 'ltr'}>
      <section className="card" role="alert">
        <h1>{t.startupFailed}</h1>
        <p className="muted small" dir="ltr">
          {error instanceof Error ? error.message : String(error)}
        </p>
        <div className="actions">
          <button className="btn primary" onClick={() => location.reload()}>
            {t.startupRetry}
          </button>
          <button className="btn" onClick={() => void saveCopy()}>
            {t.startupSaveCopy}
          </button>
          <button className="btn danger" onClick={() => void reset()}>
            {t.startupReset}
          </button>
        </div>
        {problem && (
          <p className="error" role="alert" dir="ltr">
            {problem}
          </p>
        )}
      </section>
    </main>
  );
}
