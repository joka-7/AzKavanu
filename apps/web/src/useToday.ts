import { toISODate, type ISODate } from '@kavanu/core';
import { useEffect, useState } from 'react';

function msToMidnight(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** Today's date, which changes while the screen stays open: at midnight, and on return to an app whose timers were asleep. */
export function useToday(): ISODate {
  const [today, setToday] = useState(() => toISODate(new Date()));
  useEffect(() => {
    let timer: number | undefined;
    const update = () => {
      setToday(toISODate(new Date()));
      clearTimeout(timer);
      timer = window.setTimeout(update, msToMidnight());
    };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return today;
}
