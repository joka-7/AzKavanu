import { toISODate } from '@kavanu/core';
import { useEffect, useState } from 'react';
import { useGroups, useLocale, useRepo, useServices } from '../context';
import { hebrewDateText, useShowHebrewDates } from '../hebrewDate';
import { intlFor } from '../i18n';
import type { NotifPermission } from '../platform/notifications';
import { plannedReminders } from '../reminderPlan';

/** How far ahead the next reminder is looked for, in days. */
const LOOKAHEAD_DAYS = 14;

/** Whether reminders reach this device, which one is next, and a way to try one. */
export function ReminderStatus() {
  const { notifier, replanReminders } = useServices();
  const repo = useRepo();
  const groups = useGroups();
  const { locale, t } = useLocale();
  const showHebrew = useShowHebrewDates();
  const [permission, setPermission] = useState<NotifPermission>('default');
  const [exact, setExact] = useState(true);
  const [tested, setTested] = useState(false);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      void notifier.permission().then(setPermission);
      void notifier.exactTiming().then(setExact);
    };
    check();
    // The person may be coming back from the phone's settings, where these are changed.
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [notifier]);

  const text = {
    granted: notifier.background ? t.notifGrantedNative : t.notifGranted,
    default: notifier.background ? t.notifDefaultNative : t.notifDefault,
    denied: notifier.background ? t.notifDeniedNative : t.notifDenied,
    unsupported: t.notifUnsupported,
  }[permission];
  const next = plannedReminders(repo, groups?.groups() ?? [], new Date(), LOOKAHEAD_DAYS)[0];
  const describeTime = (at: number) => {
    const day = new Intl.DateTimeFormat(intlFor(locale), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(at);
    return showHebrew ? `${day} (${hebrewDateText(toISODate(new Date(at)), locale, { year: false })})` : day;
  };

  return (
    <>
      <p>{text}</p>
      {permission === 'default' && (
        <button
          className="btn primary"
          onClick={() => {
            void notifier.requestPermission().then((granted) => {
              setPermission(granted);
              replanReminders();
            });
          }}
        >
          {t.notifEnable}
        </button>
      )}
      {permission === 'granted' && (
        <>
          <p>{next ? t.reminderNext(next.title, describeTime(next.fireAt)) : t.reminderNoneSoon(LOOKAHEAD_DAYS)}</p>
          {!exact && (
            <>
              <p className="error" role="status">{t.reminderInexact}</p>
              <button
                className="btn"
                onClick={() => {
                  void notifier.allowExactTiming().then((allowed) => {
                    setExact(allowed);
                    replanReminders();
                  });
                }}
              >
                {t.reminderAllowExact}
              </button>
            </>
          )}
          <button className="btn" onClick={() => void notifier.sendTest({ title: t.appName, body: t.reminderTestBody }).then(() => setTested(true))}>
            {t.reminderTest}
          </button>
          {tested && <p role="status">{notifier.background ? t.reminderTestSentNative : t.reminderTestSent}</p>}
        </>
      )}
      {permission !== 'unsupported' && (
        <details className="more">
          <summary>{t.reminderHelp}</summary>
          <ul>
            {(notifier.background ? t.reminderHelpNative : t.reminderHelpWeb).map((line) => (
              <li key={line}>{line}</li>
            ))}
            <li>{t.reminderHelpDone}</li>
          </ul>
        </details>
      )}
    </>
  );
}
