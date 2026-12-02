import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useLocale } from './context';

export const TOUR_SLIDES = 4;

/**
 * Four screens of the app, one at a time, in a dialog: shown on the first visit and again from the
 * settings. It is mounted only while open, so each opening starts at the first screen.
 */
export function TourDialog({ onClose }: { onClose: () => void }) {
  const { locale, t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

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
      <figure className="tour-slide">
        <img src={`./tour/${index + 1}.webp`} alt="" width="390" height="780" />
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
