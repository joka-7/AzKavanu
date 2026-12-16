import { Component, type ReactNode } from 'react';
import { useLocale } from './context';

interface Props {
  children: ReactNode;
  /** Reloads the page; injected so a test can watch it. */
  reload?: () => void;
}

const RELOADED_FLAG = 'kavanu.chunkReload';
// A screen is its own file; right after an update the open page may ask for one that no longer exists.
const MISSING_FILE = /dynamically imported module|Importing a module script failed/i;

/**
 * Keeps a failing screen from blanking the whole app. A missing screen file after an update is
 * fixed by one reload; anything else shows a message and a reload button. A class, because React
 * offers error boundaries only that way.
 */
export class ViewBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error): void {
    console.error('A screen failed to render', error);
    if (MISSING_FILE.test(error.message) && !sessionStorage.getItem(RELOADED_FLAG)) {
      // Once per visit, so a file that is really gone cannot loop.
      sessionStorage.setItem(RELOADED_FLAG, '1');
      this.reload();
    }
  }

  private reload = () => (this.props.reload ?? (() => location.reload()))();

  override render(): ReactNode {
    return this.state.failed ? <FailedView onReload={this.reload} /> : this.props.children;
  }
}

function FailedView({ onReload }: { onReload: () => void }) {
  const { t } = useLocale();
  return (
    <section className="card" role="alert">
      <p>{t.viewFailed}</p>
      <button className="btn primary" onClick={onReload}>
        {t.reloadApp}
      </button>
    </section>
  );
}
