import { APP_BASE, defaultsForLanguage, HUB_URL } from '@kavanu/core';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLocale, useRepo, useServices, useSyncStatus } from '../context';
import { saveBackupFile } from '../backupFile';
import { describeError } from '../errors';
import { useConfirm } from '../confirm';
import { setDeviceLocale } from '../deviceLanguage';
import { readJsonFile } from '../readJsonFile';
import { useShowHebrewDates } from '../hebrewDate';
import { intlFor, type Locale } from '../i18n';
import { ANDROID_APP_URL, isAndroidBrowser } from '../platform/androidApp';
import { aiKeyCount, loadAiConfig } from '../platform/ai';
import { useInstallState } from '../platform/install';
import { isNative, type NotifPermission } from '../platform/notifications';
import { POPUP_BLOCKED } from '../services';
import { chosenTheme, setTheme, type Theme } from '../theme';
import { Icon } from './Icon';
import { AiSettings } from './AiSettings';
import { clearAi } from '../platform/aiStore';
import { PathImport } from './PathImport';
import { SigningKeyLock } from './SigningKeyLock';

interface AppLink {
  readonly label: 'linkGithub' | 'linkWebsite' | 'linkCode' | 'privacy' | 'linkFeedback';
  readonly href: (locale: Locale) => string;
  readonly external: boolean;
  readonly icon: string;
}

/** The author's study apps that Az Kavanu links into, listed in settings. */
const OTHER_APPS = [
  { base: 'shasRadar', name: 'appShasRadar', desc: 'appShasRadarDesc' },
  { base: 'otVaOt', name: 'appOtVaOt', desc: 'appOtVaOtDesc' },
  { base: 'helechVaRuach', name: 'appHelechVaRuach', desc: 'appHelechVaRuachDesc' },
  { base: 'kachMispar', name: 'appKachMispar', desc: 'appKachMisparDesc' },
] as const;

const STROKE_ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const APP_LINKS: readonly AppLink[] = [
  { label: 'linkGithub', href: () => 'https://github.com/joka-7', external: true, icon: 'M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z' },
  { label: 'linkWebsite', href: () => 'https://jk-dev-7.vercel.app', external: true, icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z' },
  { label: 'linkCode', href: () => 'https://github.com/joka-7/AzKavanu', external: true, icon: 'M16 18l6-6-6-6M8 6l-6 6 6 6' },
  { label: 'privacy', href: (l) => (l === 'he' ? './privacy.html#he' : './privacy.html'), external: false, icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' },
  { label: 'linkFeedback', href: () => 'mailto:joka.dev.7@gmail.com?subject=Az%20Kavanu', external: false, icon: 'M3 4h18v13H8l-5 4z' },
];


export function SettingsView({ onOpenIntro }: { onOpenIntro: () => void }) {
  const confirm = useConfirm();
  const repo = useRepo();
  const { sync, notifier, replanReminders } = useServices();
  const status = useSyncStatus();
  const { locale, t } = useLocale();
  const installState = useInstallState();
  const showHebrewDates = useShowHebrewDates();
  const [aiKeys, setAiKeys] = useState(() => aiKeyCount(loadAiConfig()));
  const [explained, setExplained] = useState(false);
  const [theme, setThemeShown] = useState(chosenTheme);
  const [permission, setPermission] = useState<NotifPermission>('default');
  useEffect(() => {
    if (!sync.connected) sync.prepareSignIn();
  }, [sync]);
  useEffect(() => {
    void notifier.permission().then(setPermission);
  }, [notifier]);

  const message = (() => {
    switch (status.state) {
      case 'unconfigured':
        return isNative ? t.driveUnconfiguredNative : t.driveUnconfigured;
      case 'disconnected':
        return isNative ? t.driveDisconnectedNative : t.driveDisconnected;
      case 'needsReconnect':
        return t.driveNeedsReconnect;
      case 'syncing':
        return t.driveSyncing;
      case 'offline':
        return t.driveOffline;
      case 'accountMismatch':
        return t.driveMismatch;
      case 'error':
        return t.driveError(describeError(status.error, t));
      case 'synced':
        return t.driveSynced(new Date(status.at).toLocaleTimeString(intlFor(locale), { timeStyle: 'short' }));
    }
  })();
  const docErrors = status.state === 'synced' ? status.report.errors : [];
  const clockAhead = docErrors.some((e) => e.clockAhead);
  const [datesError, setDatesError] = useState<string | null>(null);
  const fixDates = async () => {
    const now = new Date().toLocaleString(intlFor(locale), { dateStyle: 'full', timeStyle: 'short' });
    if (!(await confirm(t.driveConfirmFixDates(now), { confirmLabel: t.driveFixDates }))) return;
    setDatesError(null);
    try {
      await sync.fixDates();
    } catch (err) {
      setDatesError(describeError(err, t));
    }
  };

  const importInput = useRef<HTMLInputElement>(null);
  const [importNote, setImportNote] = useState<{ ok: boolean; text: string } | null>(null);
  const importData = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // Choosing the same file again must fire another change.
    if (!file) return;
    try {
      const { changed } = await repo.importAll(await readJsonFile(file));
      setImportNote({ ok: true, text: t.importDone(changed) });
    } catch (err) {
      console.warn('Import failed', err);
      setImportNote({ ok: false, text: t.importFailed });
    }
  };

  const [driveDelete, setDriveDelete] = useState<{ ok: boolean; text: string } | null>(null);
  const deleteDriveData = async () => {
    if (!(await confirm(t.confirmDeleteDrive, { confirmLabel: t.deleteDrive }))) return;
    setDriveDelete(null);
    try {
      await sync.deleteDriveData();
      setDriveDelete({ ok: true, text: t.driveDeleted });
    } catch (err) {
      setDriveDelete({ ok: false, text: describeError(err, t) });
    }
  };

  const deleteLocal = async () => {
    if (!(await confirm(t.confirmDeleteLocal))) return;
    await sync.disconnect();
    await repo.clearAll();
    clearAi();
    location.reload();
  };

  const notifText = {
    granted: notifier.background ? t.notifGrantedNative : t.notifGranted,
    default: notifier.background ? t.notifDefaultNative : t.notifDefault,
    denied: notifier.background ? t.notifDeniedNative : t.notifDenied,
    unsupported: t.notifUnsupported,
  }[permission];

  /** One choice between a few values, under its words. */
  const choice = <T extends string>(label: string, options: readonly (readonly [T, string])[], chosen: T, onChoose: (value: T) => void, langs = false) => (
    <div className="settings-row settings-stack">
      <span aria-hidden="true">{label}</span>
      <div className="segmented wide" role="group" aria-label={label}>
        {options.map(([value, name]) => (
          <button key={value} {...(langs ? { lang: value } : {})} aria-pressed={chosen === value} onClick={() => onChoose(value)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
  /** A setting that is on or off, with a longer explanation shown on request. */
  const toggle = (label: string, checked: boolean, onChange: (on: boolean) => void, explanation?: string) => (
    <label className="settings-row">
      <span className="settings-words">
        {label}
        {explanation && <small className="settings-explain">{explanation}</small>}
      </span>
      <input type="checkbox" role="switch" className="settings-switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );

  return (
    <div className={explained ? 'stack settings show-explain' : 'stack settings'}>
      <section>
        <h2 className="settings-group">{t.settingsHelp}</h2>
        <div className="settings-card">
          <button className="settings-row settings-go" onClick={onOpenIntro}>
            {t.introOpen}
          </button>
          {!isNative && (
            <div className="settings-block">
              {installState.kind === 'installed' && <p>{t.installedNote}</p>}
              {installState.kind === 'manual' && <p>{t.installManual}</p>}
              {installState.kind === 'unavailable' && <p className="muted small">{t.installUnavailable}</p>}
              {(installState.kind === 'promptable' || isAndroidBrowser()) && (
                <div className="actions">
                  {installState.kind === 'promptable' && (
                    <button className="btn primary" onClick={() => void installState.install()}>
                      {t.installApp}
                    </button>
                  )}
                  {isAndroidBrowser() && (
                    <a className="btn" href={ANDROID_APP_URL}>
                      {t.androidApp}
                    </a>
                  )}
                </div>
              )}
              {isAndroidBrowser() && <p className="muted small settings-explain">{t.androidAppHint}</p>}
            </div>
          )}
          {toggle(t.settingsShowExplain, explained, setExplained)}
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.settingsDisplay}</h2>
        <div className="settings-card">
          {choice<Locale>(t.language, [['en', 'English'], ['he', 'עברית'], ['fr', 'Français']], locale, (l) => void setDeviceLocale(repo, l), true)}
          {choice<Theme>(t.theme, [['device', t.themeDevice], ['light', t.themeLight], ['dark', t.themeDark]], theme, (next) => {
            setTheme(next);
            setThemeShown(next);
          })}
          {choice(t.textSize, [['small', t.textSmall], ['normal', t.textNormal], ['large', t.textLarge], ['larger', t.textLarger]], repo.setting('textSize', 'normal'), (size) => void repo.setSetting('textSize', size))}
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.notifications}</h2>
        <div className="settings-card">
          <div className="settings-block">
            <p>{notifText}</p>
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
          </div>
          {toggle(t.quietRestDays, repo.setting('quietOnRestDays', false), (on) => void repo.setSetting('quietOnRestDays', on), t.quietRestDaysHint)}
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.calendarKind}</h2>
        <div className="settings-card">
          {choice(t.calendarKind, [['hebrew', t.calHebrew], ['gregorian', t.calGregorian]], repo.setting('calendar', locale === 'he' ? 'hebrew' : 'gregorian'), (kind) => void repo.setSetting('calendar', kind))}
          {toggle(t.hebrewDates, showHebrewDates, (on) => void repo.setSetting('hebrewDates', on), t.hebrewDatesHint)}
          {choice(t.torahCalendar, [['israel', t.israel], ['diaspora', t.diaspora]], repo.setting('israel', defaultsForLanguage(navigator.language).israel) ? 'israel' : 'diaspora', (place) => void repo.setSetting('israel', place === 'israel'))}
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.storage}</h2>
        <div className="settings-card settings-block">
          <p role="status">{message}</p>
          {repo.unreadableDocs().length > 0 && (
            <p className="error" role="alert">
              {t.localDocsUnreadable}
            </p>
          )}
          {docErrors.length > 0 && (
            <p className="error" role="alert">
              {docErrors.some((e) => e.needsClientUpdate) ? (isNative ? t.driveNeedsUpdateNative : t.driveNeedsUpdate) : clockAhead ? t.driveClockAhead : t.driveDocErrors(docErrors.length)}
            </p>
          )}
          {clockAhead && (
            <button className="btn" onClick={() => void fixDates()}>
              {t.driveFixDates}
            </button>
          )}
          {datesError && <p className="error" role="alert">{datesError}</p>}
          {status.state === 'needsReconnect' && status.reason === POPUP_BLOCKED && <p className="error" role="alert">{t.popupBlocked}</p>}
          {status.state === 'needsReconnect' && status.reason && status.reason !== POPUP_BLOCKED && <p className="muted small">{t.driveReason(status.reason)}</p>}
          {(status.state === 'disconnected' || status.state === 'needsReconnect') && (
            <p className="muted small settings-explain">{t.driveConnectExplain}</p>
          )}
          <div className="actions">
            {status.state === 'disconnected' && (
              <button className="btn primary" onClick={() => void sync.connect()}>
                {t.driveConnect}
              </button>
            )}
            {(status.state === 'needsReconnect' || status.state === 'error') && (
              <button className="btn primary" onClick={() => void sync.connect()}>
                {t.driveReconnect}
              </button>
            )}
            {(status.state === 'synced' || status.state === 'offline') && (
              <button className="btn" onClick={() => void sync.syncNow()}>
                {t.syncNow}
              </button>
            )}
            {sync.connected && status.state !== 'syncing' && (
              <button className="btn" onClick={() => void sync.disconnect()}>
                {t.disconnect}
              </button>
            )}
          </div>
          {driveDelete && (
            <p className={driveDelete.ok ? undefined : 'error'} role="status">
              {driveDelete.text}
            </p>
          )}
          {status.state !== 'unconfigured' && <p className="muted small">{t.drivePrivacy}</p>}
          {sync.connected && sync.groups && <SigningKeyLock groups={sync.groups} />}
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.aiKeys}</h2>
        <div className="settings-card">
          <details className="settings-fold">
            <summary className="settings-row settings-go">
              <span className="settings-words">
                {t.aiKeysRow}
                <small>{t.aiKeysSaved(aiKeys)}</small>
              </span>
            </summary>
            <div className="settings-block">
              <p>{t.aiSettingsText}</p>
              <AiSettings freeChat onChange={(config) => setAiKeys(aiKeyCount(config))} />
            </div>
          </details>
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.data}</h2>
        <div className="settings-card settings-block">
          <div className="row-list">
            <button className="row-btn" onClick={() => saveBackupFile(repo)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
              </svg>
              {t.exportData}
            </button>
            <button className="row-btn" onClick={() => importInput.current?.click()}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 15V3M7 8l5-5 5 5M5 21h14" />
              </svg>
              {t.importData}
            </button>
            <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={(e) => void importData(e)} />
            <PathImport />
            {sync.connected && (
              <button className="row-btn danger" disabled={status.state === 'syncing'} onClick={() => void deleteDriveData()}>
                <Icon name="trash" />
                {t.deleteDrive}
              </button>
            )}
            <button className="row-btn danger" onClick={() => void deleteLocal()}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
              {t.deleteLocal}
            </button>
          </div>
          {importNote && (
            <p className={importNote.ok ? undefined : 'error'} role="status">
              {importNote.text}
            </p>
          )}
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.otherApps}</h2>
        <div className="settings-card">
          <ul className="app-list">
            {OTHER_APPS.map((app) => (
              <li key={app.name}>
                <a href={APP_BASE[app.base]} target="_blank" rel="noopener noreferrer">
                  <span className="app-name">{t[app.name]}</span>
                  <span className="app-desc">{t[app.desc]}</span>
                </a>
              </li>
            ))}
            <li>
              <a href={HUB_URL} target="_blank" rel="noopener noreferrer">
                <span className="app-name">{t.appHub}</span>
                <span className="app-desc">{t.appHubDesc}</span>
              </a>
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2 className="settings-group">{t.aboutTitle}</h2>
        <div className="settings-card settings-block">
          <p>{t.aboutText}</p>
          <p className="muted small settings-explain">{t.sourcesNote}</p>
          <nav className="settings-links" aria-label={t.builtBy}>
            {APP_LINKS.map((l) => (
              <a
                key={l.label}
                href={l.href(locale)}
                {...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...STROKE_ICON}>
                  <path d={l.icon} />
                </svg>
                {t[l.label]}
              </a>
            ))}
          </nav>
        </div>
        <p className="settings-credit">{t.builtBy}</p>
      </section>
    </div>
  );
}
