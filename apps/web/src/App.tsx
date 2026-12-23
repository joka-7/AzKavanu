import { parseDoneHash, parseMeetingLink, type ISODate, type MeetingDraft } from '@kavanu/core';
import { Suspense, lazy, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocale, useRepo, useServices, useSyncStatus } from './context';
import { useConfirm } from './confirm';
import { InstallBanner } from './InstallBanner';
import { SyncStartNotice } from './SyncStartNotice';
import { ViewBoundary } from './ViewBoundary';
import { parseJoinHash } from './joinLink';
import { prefs } from './platform/prefs';
import { POPUP_BLOCKED } from './services';
import { TourDialog } from './TourDialog';
import { CalendarView } from './views/CalendarView';

// The calendar is what opens; the other screens load when first visited, which keeps the first download small.
const TracksView = lazy(() => import('./views/TracksView').then((m) => ({ default: m.TracksView })));
const GroupsView = lazy(() => import('./views/GroupsView').then((m) => ({ default: m.GroupsView })));
const ProgressView = lazy(() => import('./views/ProgressView').then((m) => ({ default: m.ProgressView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));

/** What the root font size becomes for each saved text size; all text is in rem, so it all follows. */
const TEXT_SIZES: Record<string, string> = { small: '90%', normal: '100%', large: '125%', larger: '150%' };

const TOUR_SEEN_KEY = 'azk.tourSeen';
const MODE_KEY = 'azk.mode';

type Tab = 'calendar' | 'tracks' | 'progress' | 'groups' | 'settings';
const TABS: readonly Tab[] = ['calendar', 'tracks', 'progress', 'groups', 'settings'];

type Mode = 'learn' | 'meet';
const MODES: readonly Mode[] = ['learn', 'meet'];
/**
 * The tabs each mode shows. Groups are in both: a study group is a study, and a meeting is a group.
 * Settings is in neither, so it opens in whichever mode the visitor is in.
 */
const MODE_TABS: Record<Mode, readonly Tab[]> = { learn: ['calendar', 'tracks', 'progress', 'groups'], meet: ['groups'] };

function modeOfTab(tab: Tab): Mode | null {
  return MODES.find((mode) => MODE_TABS[mode].includes(tab)) ?? null;
}

function savedMode(): Mode {
  const saved = prefs.get(MODE_KEY);
  return MODES.find((mode) => mode === saved) ?? 'learn';
}

/** The tab a history entry was made for; an entry made by anything else is the calendar. */
function tabFromState(state: unknown): Tab {
  const named: unknown = typeof state === 'object' && state !== null ? Reflect.get(state, 'kavanuTab') : undefined;
  return TABS.find((x) => x === named) ?? 'calendar';
}

export function App() {
  const { locale, t } = useLocale();
  const [join, setJoin] = useState(() => parseJoinHash(location.hash));
  const [meetingDraft, setMeetingDraft] = useState<MeetingDraft | null>(null);
  const [mode, setMode] = useState<Mode>(savedMode);
  const [tab, setTab] = useState<Tab>(() => (join ? 'groups' : MODE_TABS[mode][0] ?? 'calendar'));
  const firstTab = useRef(tab);
  // A day picked on the Progress tab; the day page starts there once, and the next visit to it starts on today again.
  const [openDay, setOpenDay] = useState<ISODate | undefined>(undefined);

  const showTab = useCallback((next: Tab) => {
    // A tab both modes show leaves the mode as it is.
    setMode((current) => (MODE_TABS[current].includes(next) ? current : (modeOfTab(next) ?? current)));
    setTab(next);
  }, []);
  useEffect(() => prefs.set(MODE_KEY, mode), [mode]);
  // Set the mode itself: the first tab of Meet is also a Study tab, which alone would not change it.
  const switchMode = (next: Mode) => {
    setMode(next);
    goTab(MODE_TABS[next][0] ?? 'calendar');
  };

  // Each tab the visitor opens is a history entry, so Back returns to the tab before it instead of
  // leaving the app (and the phone's Back button does the same); only Back from the first tab leaves.
  const goTab = (next: Tab) => {
    // A meeting link waits only while the person stays on Groups; leaving drops it, so it cannot come back stale.
    if (next !== 'groups') setMeetingDraft(null);
    if (next !== 'calendar') setOpenDay(undefined);
    if (next === tab) return;
    history.pushState({ kavanuTab: next }, '');
    showTab(next);
  };
  useEffect(() => {
    history.replaceState({ kavanuTab: firstTab.current }, '');
    const onPopState = (event: PopStateEvent) => showTab(tabFromState(event.state));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showTab]);
  const status = useSyncStatus();
  const { sync, persistent } = useServices();
  const repo = useRepo();
  const confirm = useConfirm();
  const [doneNote, setDoneNote] = useState<string | null>(null);
  // Offered on the first visit, unless the person came to a place (an invitation, or back from another app).
  const [tourOpen, setTourOpen] = useState(() => prefs.get(TOUR_SEEN_KEY) !== '1' && !location.hash && !location.search);
  // Seen is remembered as soon as it opens, so it does not come back by itself however it is closed.
  useEffect(() => {
    if (tourOpen) prefs.set(TOUR_SEEN_KEY, '1');
  }, [tourOpen]);

  // An invitation, or "done" sent back by one of the author's study apps as `#done=<track>&day=<date>`.
  // Read on arrival and whenever the hash changes, so a link opened in this same tab is not ignored.
  // An effect event reads the current repo and strings without re-running the effect: re-running it
  // on a language change would read a still-pending #join= again and jump back to the Groups tab.
  const handleHash = useEffectEvent(() => {
    const invite = parseJoinHash(location.hash);
    if (invite) {
      setJoin(invite);
      goTab('groups');
      return;
    }
    const draft = parseMeetingLink(location.hash);
    if (draft) {
      // Cleared at once, so a reload does not open the form again; the draft waits in state until it is used or cancelled.
      history.replaceState(history.state, '', location.pathname + location.search);
      setMeetingDraft(draft);
      switchMode('meet');
      return;
    }
    const back = parseDoneHash(location.hash);
    if (!back) return;
    history.replaceState(null, '', location.pathname + location.search);
    const track = repo.track(back.trackId);
    if (!track) return setDoneNote(t.doneFromAppUnknown);
    // A link can be opened by anyone who sends it, so nothing changes until the person agrees.
    void confirm(t.confirmDoneFromApp(track.title, back.date), { confirmLabel: t.markDoneBtn }).then(async (agreed) => {
      if (!agreed) return;
      await repo.setDone(back.trackId, back.date, true);
      setDoneNote(t.doneFromApp(track.title, back.date));
    });
  });
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reading the URL syncs with an external system; a "done" link must be applied once on arrival
    handleHash();
    const onHashChange = () => handleHash();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    // Buttons start saves without waiting for them; one that fails must not pass unseen.
    const onRejected = (event: PromiseRejectionEvent) => {
      console.warn('A change could not be saved', event.reason);
      setDoneNote(t.saveFailed);
    };
    window.addEventListener('unhandledrejection', onRejected);
    return () => window.removeEventListener('unhandledrejection', onRejected);
  }, [t]);

  const textSize = repo.setting('textSize', 'normal');
  useEffect(() => {
    document.documentElement.style.fontSize = TEXT_SIZES[textSize] ?? '100%';
  }, [textSize]);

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

  const allTabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'calendar', label: t.navCalendar, icon: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4' },
    { id: 'tracks', label: t.navTracks, icon: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5' },
    { id: 'progress', label: t.navProgress, icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
    { id: 'groups', label: t.navGroups, icon: 'M13 8a3 3 0 1 0-6 0 3 3 0 0 0 6 0zM3 20a6 6 0 0 1 12 0M17 5.5a2.5 2.5 0 0 1 0 5M21 20a5 5 0 0 0-3-4.5' },
  ];
  const tabs = allTabs.filter((x) => MODE_TABS[mode].includes(x.id));
  const modeLabels: Record<Mode, string> = { learn: t.modeLearn, meet: t.modeMeet };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        {t.skipToContent}
      </a>
      <header className="topbar">
        <img className="app-icon" src="./icon-192.png" alt="" width="32" height="32" />
        <h1 className="brand">{t.appName}</h1>
        <div className="modes" role="group" aria-label={t.modeSwitch}>
          {MODES.map((m) => (
            <button key={m} className="mode" aria-pressed={mode === m} onClick={() => switchMode(m)}>
              {modeLabels[m]}
            </button>
          ))}
        </div>
        {tabs.length > 1 && (
        <nav className="tabs" aria-label={t.appName}>
          {tabs.map((x) => (
            <button
              key={x.id}
              className="tab"
              aria-current={tab === x.id ? 'page' : undefined}
              onClick={() => goTab(x.id)}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={x.icon} />
              </svg>
              {x.label}
            </button>
          ))}
        </nav>
        )}
        <button className={`badge badge-${badge.tone}`} aria-label={`${badge.text}, ${t.navSettings}`} title={t.navSettings} onClick={() => goTab('settings')}>
          {badge.text}
        </button>
        <button
          className="icon-btn"
          aria-label={t.navSettings}
          aria-current={tab === 'settings' ? 'page' : undefined}
          onClick={() => goTab('settings')}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </header>
      <InstallBanner />
      {!persistent && (
        <p className="done-note reconnect-note" role="alert">
          {t.storageMemoryOnly}
        </p>
      )}
      <SyncStartNotice />
      {status.state === 'needsReconnect' && (
        <p className="done-note reconnect-note" role="status">
          {status.reason === POPUP_BLOCKED ? t.popupBlocked : t.reconnectBanner}
          <button className="btn primary" onClick={() => void sync.connect()}>
            {t.driveReconnect}
          </button>
        </p>
      )}
      {doneNote && (
        <p className="done-note" role="status">
          {doneNote} <button className="btn" onClick={() => setDoneNote(null)}>{t.dismiss}</button>
        </p>
      )}
      <main id="main" tabIndex={-1} className="main">
        <ViewBoundary key={tab}>
        <Suspense fallback={<p className="muted" role="status">{t.loading}</p>}>
        {tab === 'calendar' && <CalendarView initialDate={openDay} onAddTrack={() => goTab('tracks')} />}
        {tab === 'tracks' && <TracksView />}
        {tab === 'progress' && (
          <ProgressView
            onOpenDay={(date) => {
              setOpenDay(date);
              goTab('calendar');
            }}
          />
        )}
        {tab === 'groups' && (
          <GroupsView
            join={join}
            onJoinHandled={() => {
              setJoin(null);
              history.replaceState(null, '', location.pathname + location.search);
            }}
            meetingDraft={meetingDraft}
            onMeetingDraftHandled={() => setMeetingDraft(null)}
            onOpenSettings={() => goTab('settings')}
            mode={mode}
            onSwitchMode={switchMode}
          />
        )}
        {tab === 'settings' && <SettingsView onOpenTour={() => setTourOpen(true)} />}
        </Suspense>
        </ViewBoundary>
      </main>
      {tourOpen && <TourDialog onClose={() => setTourOpen(false)} />}
    </div>
  );
}
