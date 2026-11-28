import { parseDoneHash } from '@kavanu/core';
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
  const [doneNote, setDoneNote] = useState<string | null>(null);

  // One of the author's study apps sends "done" back as `#done=<track>&day=<date>`.
  useEffect(() => {
    const back = parseDoneHash(location.hash);
    if (!back) return;
    history.replaceState(null, '', location.pathname + location.search);
    const track = repo.track(back.trackId);
    if (!track) return setDoneNote(t.doneFromAppUnknown);
    void repo.setDone(back.trackId, back.date, true).then(() => setDoneNote(t.doneFromApp(track.title, back.date)));
    // Once, on arrival: the hash is gone after this.
  }, []);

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
    { id: 'settings', label: t.navSettings },
  ];

  return (
    <div className="shell">
      <header className="topbar">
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
        <button
          className="badge"
          lang={locale === 'he' ? 'en' : 'he'}
          onClick={() => void repo.setSetting('locale', locale === 'he' ? 'en' : 'he')}
        >
          {locale === 'he' ? 'English' : 'עברית'}
        </button>
        <button className={`badge badge-${badge.tone}`} onClick={() => setTab('settings')}>
          {badge.text}
        </button>
      </header>
      {doneNote && (
        <p className="done-note" role="status">
          {doneNote} <button className="btn" onClick={() => setDoneNote(null)}>{t.dismiss}</button>
        </p>
      )}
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
      <footer className="footer">
        <a href={locale === 'he' ? './privacy.html#he' : './privacy.html'}>{t.privacy}</a>
      </footer>
    </div>
  );
}
