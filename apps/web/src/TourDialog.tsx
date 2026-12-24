import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useBackLayer } from './backLayers';
import { useLocale, useRepo } from './context';
import { setDeviceLocale } from './deviceLanguage';
import type { Locale } from './i18n';

export const TOUR_SLIDES = 5;
/** The screens that have a screenshot; the last, the groups, needs a Google sign-in, so an icon stands for it. */
export const TOUR_SCREENSHOTS = 4;
const GROUPS_ICON = 'M13 8a3 3 0 1 0-6 0 3 3 0 0 0 6 0zM3 20a6 6 0 0 1 12 0M17 5.5a2.5 2.5 0 0 1 0 5M21 20a5 5 0 0 0-3-4.5';

/**
 * Four screens of the app, one at a time, in a dialog: shown on the first visit and again from the
 * settings. It is mounted only while open, so each opening starts at the first screen.
 */
export function TourDialog({ onClose }: { onClose: () => void }) {
  const { locale, t } = useLocale();
  const repo = useRepo();
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  useBackLayer(true, () => dialog.current?.close());

  const step = (delta: number) => setIndex((i) => Math.min(TOUR_SLIDES - 1, Math.max(0, i + delta)));
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const forward = locale === 'he' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key === forward) step(1);
    else if (event.key === (forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft')) step(-1);
  };
  // A click on the dimmed area outside the dialog closes it.
  const onBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) dialog.current?.close();
  };

  return (
    <dialog ref={dialog} className="tour" aria-labelledby="tour-title" onClose={onClose} onKeyDown={onKeyDown} onClick={onBackdropClick}>
      <div className="tour-head">
        <h2 id="tour-title">{t.tourTitle}</h2>
        <button className="btn" onClick={() => dialog.current?.close()}>
          {t.tourClose}
        </button>
      </div>
      {/* The first visit follows the device's language, so the person can change it here, before anything else. */}
      <div className="segmented wide" role="group" aria-label={t.language}>
        {(['en', 'he', 'fr'] as Locale[]).map((l) => (
          <button key={l} lang={l} aria-pressed={locale === l} onClick={() => void setDeviceLocale(repo, l)}>
            {l === 'en' ? 'English' : l === 'he' ? 'עברית' : 'Français'}
          </button>
        ))}
      </div>
      <figure className="tour-slide">
        {index < TOUR_SCREENSHOTS ? (
          <img src={`./tour/${locale}/${index + 1}.webp`} alt="" width="390" height="780" />
        ) : (
          <svg className="tour-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={GROUPS_ICON} />
          </svg>
        )}
        <figcaption>{t.tourSlides[index]}</figcaption>
      </figure>
      <div className="tour-nav">
        <button className="btn" disabled={index === 0} onClick={() => step(-1)}>
          {t.tourPrev}
        </button>
        <span aria-live="polite">{t.tourStep(index + 1, TOUR_SLIDES)}</span>
        <button className="btn" disabled={index === TOUR_SLIDES - 1} onClick={() => step(1)}>
          {t.tourNext}
        </button>
      </div>
    </dialog>
  );
}
