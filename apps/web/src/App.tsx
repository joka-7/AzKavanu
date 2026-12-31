import { parseDoneHash, parseMeetingLink, type ISODate, type MeetingDraft } from '@kavanu/core';
import { Suspense, lazy, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { AppUpdateNotice } from './AppUpdateNotice';
import { backClosedLayer, pushScreen } from './backLayers';
import { BackupNotice } from './BackupNotice';
import { useLocale, useRepo, useServices, useSyncStatus } from './context';
import { useConfirm } from './confirm';
import { InstallBanner } from './InstallBanner';
import { Introduction } from './Introduction';
import { ScreenSwitch, type ScreenChoice } from './ScreenSwitch';
import { SyncStartNotice } from './SyncStartNotice';
import { TABS, parseTabHash, tabHash, type Tab } from './tabLink';
import { ViewBoundary } from './ViewBoundary';
import { parseJoinHash } from './joinLink';
import { prefs } from './platform/prefs';
import { POPUP_BLOCKED } from './services';
import { CalendarView } from './views/CalendarView';

// The calendar is what opens; the other screens load when first visited, which keeps the first download small.
const TracksView = lazy(() => import('./views/TracksView').then((m) => ({ default: m.TracksView })));
const GroupsView = lazy(() => import('./views/GroupsView').then((m) => ({ default: m.GroupsView })));
const ProgressView = lazy(() => import('./views/ProgressView').then((m) => ({ default: m.ProgressView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));

/** What the root font size becomes for each saved text size; all text is in rem, so it all follows. */
const TEXT_SIZES: Record<string, string> = { small: '90%', normal: '100%', large: '125%', larger: '150%' };

/** Named after the tour that the introduction replaced, so someone who has seen that one is not shown this one unasked. */
const INTRO_SEEN_KEY = 'azk.tourSeen';

const ICONS = {
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  people: 'M13 8a3 3 0 1 0-6 0 3 3 0 0 0 6 0zM3 20a6 6 0 0 1 12 0M17 5.5a2.5 2.5 0 0 1 0 5M21 20a5 5 0 0 0-3-4.5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
} as const;

/** One button of the tab bar: what the person learns alone, or what is done with others, may hold two screens. */
interface Section {
  id: 'calendar' | 'study' | 'together';
  label: string;
  icon: string;
  /** The screen the button opens. */
  opens: Tab;
  screens: readonly ScreenChoice<Tab>[];
}

/** The screen a history entry was made for; an entry made by anything else is the calendar. */
function tabFromState(state: unknown): Tab {
  const named: unknown = typeof state === 'object' && state !== null ? Reflect.get(state, 'kavanuTab') : undefined;
  return TABS.find((x) => x === named) ?? 'calendar';
}

/** The address of a screen, keeping the path and query the app was served from. */
const screenUrl = (tab: Tab, date?: ISODate): string => `${location.pathname}${location.search}${tabHash(tab, date)}`;

export function App() {
  const { locale, t } = useLocale();
  const [join, setJoin] = useState(() => parseJoinHash(location.hash));
  const [meetingDraft, setMeetingDraft] = useState<MeetingDraft | null>(null);
  /** An invitation does not say what it is for: one to a meeting moves the person from Groups to Meetings once they joined. */
  const [joinedMeeting, setJoinedMeeting] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(() => (join ? 'groups' : (parseTabHash(location.hash)?.tab ?? 'calendar')));
  const firstTab = useRef(tab);
  // A day picked on the Progress tab; the day page starts there once, and the next visit to it starts on today again.
  const [openDay, setOpenDay] = useState<ISODate | undefined>(() => parseTabHash(location.hash)?.date);

  // "Add your first track" opens the chooser itself, not the empty list of tracks.
  const [addingFirst, setAddingFirst] = useState(false);

  // Each tab the visitor opens is a history entry, so Back returns to the tab before it instead of
  // leaving the app (and the phone's Back button does the same); only Back from the first tab leaves.
  const goTab = (next: Tab) => {
    // A meeting link waits only while the person stays on Meetings; leaving drops it, so it cannot come back stale.
    if (next !== 'meetings') {
      setMeetingDraft(null);
      setJoinedMeeting(null);
    }
    if (next !== 'calendar') setOpenDay(undefined);
    if (next !== 'tracks') setAddingFirst(false);
    if (next === tab) return;
    pushScreen({ kavanuTab: next }, screenUrl(next));
    setTab(next);
  };
  // Before the effects of anything open on top (the introduction), which add an entry of their own above this one.
  useLayoutEffect(() => history.replaceState({ kavanuTab: firstTab.current }, ''), []);
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      // The skip link moves within the screen; it is not a way to another one.
      if (backClosedLayer(event.state) || location.hash === '#main') return;
      setAddingFirst(false);
      setOpenDay(parseTabHash(location.hash)?.date);
      setTab(tabFromState(event.state));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  // Keeps the address on the day being looked at. An invitation or a "done" link not yet read is left alone.
  const showDayInAddress = (date: ISODate | undefined) => {
    if (location.hash && !parseTabHash(location.hash)) return;
    history.replaceState(history.state, '', screenUrl('calendar', date));
  };
  const status = useSyncStatus();
  const { sync, persistent } = useServices();
  const repo = useRepo();
  const confirm = useConfirm();
  const [doneNote, setDoneNote] = useState<string | null>(null);
  // Offered on the first visit, unless the person came to a place (an invitation, or back from another app).
  const [introOpen, setIntroOpen] = useState(() => prefs.get(INTRO_SEEN_KEY) !== '1' && !location.hash && !location.search);
  // Seen is remembered as soon as it opens, so it does not come back by itself however it is closed.
  useEffect(() => {
    if (introOpen) prefs.set(INTRO_SEEN_KEY, '1');
  }, [introOpen]);
  // Its steps move between the screens without history entries of their own; closing it returns to the screen it opened on.
  const introFrom = useRef<Tab>(tab);
  const closeIntro = () => {
    setIntroOpen(false);
    setTab(introFrom.current);
    window.scrollTo(0, 0);
  };

  // An invitation, or "done" sent back by one of the author's study apps as `#done=<track>&day=<date>`.
  // Read on arrival and whenever the hash changes, so a link opened in this same tab is not ignored.
  // An effect event reads the current repo and strings without re-running the effect: re-running it
  // on a language change would read a still-pending #join= again and jump back to the Groups tab.
  const handleHash = useEffectEvent(() => {
    const invite = parseJoinHash(location.hash);
    if (invite) {
      setIntroOpen(false);
      setJoin(invite);
      goTab('groups');
      return;
    }
    const draft = parseMeetingLink(location.hash);
    if (draft) {
      // Cleared at once, so a reload does not open the form again; the draft waits in state until it is used or cancelled.
      history.replaceState(history.state, '', location.pathname + location.search);
      setIntroOpen(false);
      goTab('meetings');
      setMeetingDraft(draft);
      return;
    }
    const link = parseTabHash(location.hash);
    if (link) {
      history.replaceState({ kavanuTab: link.tab }, '');
      setTab(link.tab);
      setOpenDay(link.date);
      return;
    }
    const back = parseDoneHash(location.hash);
    if (!back) return;
    history.replaceState({ kavanuTab: tab }, '', screenUrl(tab));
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

  const sections: Section[] = [
    { id: 'calendar', label: t.navCalendar, icon: ICONS.calendar, opens: 'calendar', screens: [{ id: 'calendar', label: t.navCalendar, icon: ICONS.calendar }] },
    {
      id: 'study',
      label: t.navStudy,
      icon: ICONS.book,
      opens: 'tracks',
      screens: [
        { id: 'tracks', label: t.navTracks, icon: ICONS.book },
        { id: 'progress', label: t.navProgress, icon: ICONS.chart },
      ],
    },
    {
      id: 'together',
      label: t.navTogether,
      icon: ICONS.people,
      // An invitation still waiting for an answer is on the groups screen.
      opens: join ? 'groups' : 'meetings',
      screens: [
        { id: 'meetings', label: t.meetings, icon: ICONS.clock, hint: t.meetingsHint },
        { id: 'groups', label: t.studyGroups, icon: ICONS.people, hint: t.studyGroupsHint },
      ],
    },
  ];
  const section = sections.find((s) => s.screens.some((x) => x.id === tab));
  const switched = section !== undefined && section.screens.length > 1;
  // Each side of a switch has a colour of its own, which the page under it takes too.
  const mainClass = !switched ? 'main' : section.screens[0]?.id === tab ? 'main sided' : 'main sided second-side';

  return (
    <div className="shell" inert={introOpen}>
      <a className="skip-link" href="#main">
        {t.skipToContent}
      </a>
      <header className="topbar">
        <img className="app-icon" src="./icon-192.png" alt="" width="32" height="32" />
        <h1 className="brand">{t.appName}</h1>
        <nav className="tabs" aria-label={t.appName}>
          {sections.map((x) => (
            <button
              key={x.id}
              className="tab"
              data-intro={x.id}
              aria-current={section?.id === x.id ? 'page' : undefined}
              onClick={() => {
                if (section?.id !== x.id) goTab(x.opens);
              }}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={x.icon} />
              </svg>
              {x.label}
            </button>
          ))}
        </nav>
        <button className={`badge badge-${badge.tone}`} aria-label={`${badge.text}, ${t.navSettings}`} title={t.navSettings} onClick={() => goTab('settings')}>
          {badge.text}
        </button>
        <button
          className="icon-btn"
          data-intro="settings"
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
      <AppUpdateNotice />
      {tab === 'calendar' && !introOpen && <InstallBanner />}
      {tab === 'calendar' && !introOpen && <BackupNotice />}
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
      <main id="main" tabIndex={-1} className={mainClass}>
        {switched && <ScreenSwitch label={section.label} screens={section.screens} current={tab} onPick={goTab} />}
        <ViewBoundary key={tab === 'calendar' ? `${tab}/${openDay ?? ''}` : tab}>
        <Suspense fallback={<p className="muted" role="status">{t.loading}</p>}>
        {tab === 'calendar' && <CalendarView initialDate={openDay} onShowDate={showDayInAddress} onAddTrack={() => {
              setAddingFirst(true);
              goTab('tracks');
            }} onOpenMeetings={() => goTab('meetings')} />}
        {tab === 'tracks' && <TracksView startNew={addingFirst} />}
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
            kind="study"
            join={join}
            onJoinHandled={() => {
              setJoin(null);
              history.replaceState({ kavanuTab: tab }, '', screenUrl(tab));
            }}
            onMeetingJoined={(id) => {
              goTab('meetings');
              setJoinedMeeting(id);
            }}
            onOpenSettings={() => goTab('settings')}
          />
        )}
        {tab === 'meetings' && (
          <GroupsView
            kind="meetings"
            joinedMeeting={joinedMeeting}
            meetingDraft={meetingDraft}
            onMeetingDraftHandled={() => setMeetingDraft(null)}
            onOpenSettings={() => goTab('settings')}
          />
        )}
        {tab === 'settings' && (
          <SettingsView
            onOpenIntro={() => {
              introFrom.current = tab;
              setIntroOpen(true);
            }}
          />
        )}
        </Suspense>
        </ViewBoundary>
      </main>
      {introOpen && <Introduction onScreen={setTab} onClose={closeIntro} />}
    </div>
  );
}
