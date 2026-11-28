import { useEffect, useState } from 'react';
import { useLocale, useRepo, useSyncStatus } from './context';
import { GroupsView } from './views/GroupsView';
import { CalendarView } from './views/CalendarView';
import { SettingsView } from './views/SettingsView';
import { TracksView } from './views/TracksView';

type Tab = 'calendar' | 'tracks' | 'groups' | 'settings';

/** Invitation links look like `…/#join=<driveFileId>`. */
function joinFileFromHash(): string | null {
  const m = /^#join=([A-Za-z0-9_-]{10,200})$/.exec(location.hash);
  return m ? m[1]! : null;
}

export function App() {
  const { locale, t } = useLocale();
  const [joinFile, setJoinFile] = useState(joinFileFromHash);
  const [tab, setTab] = useState<Tab>(joinFile ? 'groups' : 'calendar');
  const status = useSyncStatus();
  const repo = useRepo();

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'he' ? 'rtl' : 'ltr';
    document.title = t.appName;
  }, [locale, t]);

  const badge = (() => {
    switch (status.state) {
      case 'unconfigured':
      case 'disconnected':
        return { text: t.statusLocal, tone: 'muted' };
      case 'syncing':
        return { text: t.statusSyncing, tone: 'muted' };
      case 'synced':
        return status.report.errors.length
          ? { text: t.statusAttention, tone: 'warn' }
          : { text: t.statusSynced, tone: 'ok' };
      case 'offline':
        return { text: t.statusOffline, tone: 'muted' };
      default:
        return { text: t.statusAttention, tone: 'warn' };
    }
  })();

  const tabs: { id: Tab; label: string }[] = [
    { id: 'calendar', label: t.navCalendar },
    { id: 'tracks', label: t.navTracks },
    { id: 'groups', label: t.navGroups },
  ];

  return (
    <div className="shell">
      <header className="topbar">
        <img className="app-icon" src="./icon-192.png" alt="" width="32" height="32" />
        <h1 className="brand">{t.appName}</h1>
        <nav className="tabs" aria-label={t.appName}>
          {tabs.map((x) => (
            <button
              key={x.id}
              className="tab"
              aria-current={tab === x.id ? 'page' : undefined}
              onClick={() => setTab(x.id)}
            >
              {x.label}
            </button>
          ))}
        </nav>
        <button className={`badge badge-${badge.tone}`} onClick={() => setTab('settings')}>
          {badge.text}
        </button>
        <button
          className="icon-btn"
          aria-label={t.navSettings}
          aria-current={tab === 'settings' ? 'page' : undefined}
          onClick={() => setTab('settings')}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </header>
      <main className="main">
        {tab === 'calendar' && <CalendarView onAddTrack={() => setTab('tracks')} />}
        {tab === 'tracks' && <TracksView />}
        {tab === 'groups' && (
          <GroupsView
            joinFile={joinFile}
            onJoinHandled={() => {
              setJoinFile(null);
              history.replaceState(null, '', location.pathname + location.search);
            }}
            onOpenSettings={() => setTab('settings')}
          />
        )}
        {tab === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}
