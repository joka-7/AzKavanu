import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useRepo } from './context';
import { useModal } from './useModal';

type IntroScreen = 'calendar' | 'tracks' | 'meetings' | 'settings';

interface IntroStep {
  screen: IntroScreen;
  /** What gets the frame: the first of these `data-intro` names that is there; the tab stands for what is not. */
  mark: readonly string[];
  /** What to scroll to, once the screen has drawn it. */
  show?: readonly string[];
}

/** The steps, one for each line of `introLines`. Someone who has tracks sees the button that adds another. */
export function introSteps(hasTracks: boolean): readonly IntroStep[] {
  return [
    hasTracks ? { screen: 'tracks', mark: ['new-track', 'study'], show: ['new-track'] } : { screen: 'calendar', mark: ['first-track', 'calendar'], show: ['first-track'] },
    { screen: 'calendar', mark: ['done', 'calendar'], show: ['done', 'month'] },
    { screen: 'tracks', mark: ['study'] },
    { screen: 'meetings', mark: ['together'] },
    { screen: 'settings', mark: ['settings'] },
  ];
}

const find = (names: readonly string[]): HTMLElement | null => {
  for (const name of names) {
    const element = document.querySelector<HTMLElement>(`[data-intro="${name}"]`);
    if (element) return element;
  }
  return null;
};

/** Around what is marked, so that the frame does not touch it. */
const GAP = 6;
/** The least between the frame and the edge of the screen. */
const EDGE = 4;
/** Between what is marked and the bar or the header. */
const MARGIN = 14;

/** Scrolls so that `element` stands between the header and the bar; one too tall for that is shown from `data-intro-from`. */
function bringIntoView(element: HTMLElement, top: number, bottom: number): void {
  const fits = element.getBoundingClientRect().height + 2 * MARGIN <= bottom - top;
  const target = fits ? element : (element.querySelector('[data-intro-from]') ?? element);
  const rect = target.getBoundingClientRect();
  if (!fits || rect.top < top + MARGIN) window.scrollBy(0, rect.top - top - MARGIN);
  else if (rect.bottom + MARGIN > bottom) window.scrollBy(0, rect.bottom + MARGIN - bottom);
}

/**
 * Explains the app on its own screens: a low bar above the tabs with a line for each step, and a frame
 * around what the line is about. Each step opens the screen it explains, so there is nothing to press in
 * the app itself, which does not answer until the introduction is closed; it can be scrolled.
 */
export function Introduction({ onScreen, onClose }: { onScreen: (screen: IntroScreen) => void; onClose: () => void }) {
  const { t } = useLocale();
  const repo = useRepo();
  const [steps] = useState(() => introSteps(repo.tracks().some((x) => !x.archived)));
  const [index, setIndex] = useState(0);
  const next = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const { box, onKeyDown } = useModal<HTMLDivElement>(next, onClose);
  const last = index === steps.length - 1;

  const open = useEffectEvent((screen: IntroScreen) => onScreen(screen));
  useLayoutEffect(() => {
    const step = steps[index];
    if (!step) return;
    open(step.screen);
    window.scrollTo(0, 0);
    // A screen may still be loading, and the page may be scrolled or turned: the frame follows what it marks.
    let shown = false;
    let request = 0;
    const follow = () => {
      request = requestAnimationFrame(follow);
      const bar = box.current;
      const ring = frame.current;
      const tabs = document.querySelector('.tabs');
      const header = document.querySelector('.topbar');
      if (!bar || !ring || !tabs || !header) return;
      bar.style.bottom = `${window.innerHeight - tabs.getBoundingClientRect().top}px`;
      document.documentElement.style.setProperty('--intro-bar', `${bar.offsetHeight}px`);
      const show = shown ? null : find(step.show ?? []);
      if (show) {
        shown = true;
        bringIntoView(show, header.getBoundingClientRect().bottom, bar.getBoundingClientRect().top);
      }
      const mark = find(step.mark);
      ring.hidden = !mark;
      if (!mark) return;
      const rect = mark.getBoundingClientRect();
      const inTabs = tabs.contains(mark);
      const gap = inTabs ? 0 : GAP;
      // What is marked on the page may be scrolled behind the header or the bar, and its frame goes with it.
      const onPage = !inTabs && !header.contains(mark);
      const highest = onPage ? header.getBoundingClientRect().bottom : EDGE;
      const lowest = onPage ? bar.getBoundingClientRect().top : window.innerHeight - EDGE;
      const left = Math.max(EDGE, rect.left - gap);
      const top = Math.min(lowest, Math.max(highest, rect.top - gap));
      const height = Math.max(0, Math.min(lowest, rect.bottom + gap) - top);
      ring.classList.toggle('away', height === 0);
      ring.style.left = `${left}px`;
      ring.style.top = `${top}px`;
      ring.style.width = `${Math.min(document.documentElement.clientWidth - EDGE, rect.right + gap) - left}px`;
      ring.style.height = `${height}px`;
    };
    follow();
    return () => cancelAnimationFrame(request);
  }, [steps, index, box]);
  useEffect(() => () => void document.documentElement.style.removeProperty('--intro-bar'), []);

  return createPortal(
    <>
      <div ref={frame} className="intro-frame" aria-hidden="true" />
      <div ref={box} className="intro" role="dialog" aria-modal="true" aria-label={t.introOpen} onKeyDown={onKeyDown}>
        <p aria-live="polite">{t.introLines[index]}</p>
        <div className="intro-nav">
          <span>{t.introStep(index + 1, steps.length)}</span>
          {index > 0 && (
            <button className="intro-prev" onClick={() => setIndex(index - 1)}>
              {t.introPrev}
            </button>
          )}
          <button ref={next} className="intro-next" onClick={() => (last ? onClose() : setIndex(index + 1))}>
            {last ? t.introDone : t.introNext}
          </button>
          <button className="intro-close" onClick={onClose}>
            {t.introClose}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
