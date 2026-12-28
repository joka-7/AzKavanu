import { HDate, HebrewCalendar } from '@hebcal/core';
import { describe, expect, it } from 'vitest';
import {
  FIXED_CYCLES,
  SHAS_TRACTATES,
  eventIcs,
  eventsIcs,
  deviceCalendarEvent,
  firstOccurrence,
  googleCalendarUrl,
  parashaRef,
  type Recurrence,
  repeatFromRecurrence,
  unitsPerSessionToFinish,
  parseDoneHash,
  mishnahDayRef,
  mishnahRef,
  talmudRef,
  resolveAppLinks,
  rruleOf,
  buildIcs,
  resolveExtraLinks,
  HlcClock,
  getCurriculum,
  occurrence,
  periodProgress,
  addDays,
  compareHlc,
  mergeDocs,
  planReminders,
  resolveLink,
  safe,
  sessionOn,
  toLocalDate,
  type RecordDoc,
  type StudyTrack,
} from '../src';

const base = {
  color: '#3b6fd4',
  reminders: [],
  archived: false,
  deleted: false,
  hlc: '000000000000001-00000-d1',
};

const daf: StudyTrack = {
  ...base,
  id: 't_daf',
  title: 'Daf Yomi',
  schedule: { kind: 'fixedCycle', cycle: 'dafYomi' },
  link: { provider: 'builtin' },
};

const chapters: StudyTrack = {
  ...base,
  id: 't_seq',
  title: 'Book',
  schedule: {
    kind: 'sequential',
    curriculum: 'custom',
    advance: 'calendar',
    startDate: '2026-11-01',
    unitLabel: 'Chapter',
    startUnit: 1,
    unitsPerSession: 2,
    totalUnits: 7,
    recurrence: { type: 'daily' },
  },
  link: { provider: 'template', urlTemplate: 'https://example.org/book/{firstUnit}?d={date}' },
};

const history: StudyTrack = {
  ...base,
  id: 't_hist',
  title: 'History',
  schedule: { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'weekly', daysOfWeek: [0, 2, 4] } },
  link: { provider: 'none' },
};

describe('hlc', () => {
  it('is monotonic even when the wall clock stalls or goes backwards', () => {
    let now = 1000;
    const c = new HlcClock('d1', () => now);
    const a = c.tick();
    const b = c.tick();
    now = 500;
    const d = c.tick();
    expect(compareHlc(a, b)).toBeLessThan(0);
    expect(compareHlc(b, d)).toBeLessThan(0);
  });

  it('advances past observed remote stamps', () => {
    const fast = new HlcClock('fast', () => 9_000_000);
    const slow = new HlcClock('slow', () => 1000);
    const remote = fast.tick();
    slow.observe(remote);
    expect(compareHlc(slow.tick(), remote)).toBeGreaterThan(0);
  });
});

describe('mergeDocs', () => {
  const doc = (records: Record<string, { hlc: string; v: number }>): RecordDoc<any> => ({ schemaVersion: 1, records });
  const a = doc({ x: { hlc: '2', v: 1 }, y: { hlc: '1', v: 1 } });
  const b = doc({ y: { hlc: '3', v: 2 }, z: { hlc: '1', v: 2 } });

  it('keeps the newest record per key and reports both directions', () => {
    const r = mergeDocs(a, b);
    expect(r.merged.records).toEqual({ x: { hlc: '2', v: 1 }, y: { hlc: '3', v: 2 }, z: { hlc: '1', v: 2 } });
    expect(r.localChanged).toBe(true);
    expect(r.remoteStale).toBe(true);
  });

  it('is commutative and idempotent', () => {
    const ab = mergeDocs(a, b).merged;
    expect(mergeDocs(b, a).merged).toEqual(ab);
    const again = mergeDocs(ab, b);
    expect(again.merged).toEqual(ab);
    expect(again.localChanged).toBe(false);
  });
});

describe('schedule', () => {
  it('computes Daf Yomi from the date alone', () => {
    const s = sessionOn(daf, '2026-11-11')!;
    expect(s.label).toBe('Bechorot 54');
    expect(s.labelHe).toContain('בכורות');
    expect(resolveLink(daf, s)).toBe('https://www.sefaria.org/Bekhorot.54a?lang=bi');
    expect(sessionOn(daf, '2026-11-12')!.label).toBe('Bechorot 55');
  });

  it('computes Mishna Yomi', () => {
    const t: StudyTrack = { ...daf, id: 't_m', schedule: { kind: 'fixedCycle', cycle: 'mishnaYomi' } };
    const s = sessionOn(t, '2026-11-11')!;
    expect(s.label).toBe('Oholot 17:3-4');
    expect(resolveLink(t, s)).toContain('Mishnah_Oholot.17.3-4');
  });

  it('walks sequential units and stops at the end', () => {
    expect(sessionOn(chapters, '2026-10-31')).toBeNull();
    expect(sessionOn(chapters, '2026-11-01')!.label).toBe('Chapter 1–2');
    expect(sessionOn(chapters, '2026-11-03')!.label).toBe('Chapter 5–6');
    expect(sessionOn(chapters, '2026-11-04')!.label).toBe('Chapter 7');
    expect(sessionOn(chapters, '2026-11-05')).toBeNull();
  });

  it('numbers weekly sessions across weeks', () => {
    // 2026-11-01 is a Sunday.
    expect(sessionOn(history, '2026-11-01')!.sessionIndex).toBe(1);
    expect(sessionOn(history, '2026-11-02')).toBeNull();
    expect(sessionOn(history, '2026-11-03')!.sessionIndex).toBe(2);
    expect(sessionOn(history, '2026-11-05')!.sessionIndex).toBe(3);
    expect(sessionOn(history, '2026-11-08')!.sessionIndex).toBe(4);
    expect(sessionOn(history, '2026-11-19')!.sessionIndex).toBe(9);
  });

  it('counts weekly sessions when the start date is mid-week', () => {
    const t: StudyTrack = { ...history, schedule: { ...history.schedule, startDate: '2026-11-04' } as any };
    // Wed start: occurrences Thu 5, Sun 8, Tue 10, Thu 12
    const idx = ['2026-11-05', '2026-11-08', '2026-11-10', '2026-11-12'].map((d) => sessionOn(t, d)!.sessionIndex);
    expect(idx).toEqual([1, 2, 3, 4]);
  });
});

describe('links', () => {
  it('fills templates and encodes values', () => {
    const s = sessionOn(chapters, '2026-11-02')!;
    expect(resolveLink(chapters, s)).toBe('https://example.org/book/3?d=2026-11-02');
  });

  it('leaves a placeholder that names no session value as typed, even one Object.prototype has', () => {
    const t: StudyTrack = { ...chapters, link: { provider: 'template', urlTemplate: 'https://example.org/{constructor}/{unknown}' } };
    expect(resolveLink(t, sessionOn(t, '2026-11-02')!)).toBe('https://example.org/%7Bconstructor%7D/%7Bunknown%7D');
  });

  it('refuses non-http links', () => {
    const t: StudyTrack = { ...chapters, link: { provider: 'template', urlTemplate: 'javascript:alert({date})' } };
    expect(resolveLink(t, sessionOn(t, '2026-11-02')!)).toBeNull();
  });
});

describe('planReminders', () => {
  const t: StudyTrack = {
    ...history,
    reminders: [
      { id: 'am', time: '07:00', onlyIfNotDone: false },
      { id: 'pm', time: '21:00', onlyIfNotDone: true },
    ],
  };
  const now = toLocalDate('2026-11-01', 12, 0);

  it('plans future reminders only on scheduled days', () => {
    const plan = planReminders([t], () => ({}), now, { windowDays: 3 });
    expect(plan.map((n) => n.id)).toEqual(['t_hist|2026-11-01|pm', 't_hist|2026-11-03|am', 't_hist|2026-11-03|pm']);
    expect(plan[0]!.fireAt).toBe(toLocalDate('2026-11-01', 21, 0).getTime());
  });

  it('drops the nudge once the day is done', () => {
    const plan = planReminders([t], () => ({ doneDates: ['2026-11-01'] }), now, { windowDays: 3 });
    expect(plan.map((n) => n.id)).not.toContain('t_hist|2026-11-01|pm');
    expect(plan).toHaveLength(2);
  });

  describe('on chosen weekdays', () => {
    // Daf Yomi runs every day; 1 Nov 2026 is a Sunday.
    const daily = (days?: number[]): StudyTrack => ({ ...daf, reminders: [{ id: 'r', time: '21:00', onlyIfNotDone: true, ...(days ? { days } : {}) }] });
    const morning = toLocalDate('2026-11-01', 8, 0);
    const dates = (plan: { date: string }[]) => plan.map((n) => n.date);

    it.each([
      { name: 'no weekdays means every scheduled day', days: undefined, expected: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'] },
      { name: 'an empty list also means every day', days: [], expected: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'] },
      { name: 'Sunday and Tuesday only', days: [0, 2], expected: ['2026-11-01', '2026-11-03'] },
      { name: 'Saturday only', days: [6], expected: ['2026-11-07'] },
    ])('$name', ({ days, expected }) => {
      expect(dates(planReminders([daily(days)], () => ({}), morning, { windowDays: 7 }))).toEqual(expected);
    });

    it('still stays quiet on a chosen weekday once the day is done', () => {
      const plan = planReminders([daily([0, 2])], () => ({ doneDates: ['2026-11-03'] }), morning, { windowDays: 7 });
      expect(dates(plan)).toEqual(['2026-11-01']);
    });

    describe('a rule for chosen weekdays replaces the every-day rule on those days', () => {
      const everyDay = { id: 'all', time: '20:00', onlyIfNotDone: true };
      const fridays = { id: 'fri', time: '14:00', onlyIfNotDone: true, days: [5] };
      const plan = (doneDates: string[] = []) =>
        planReminders([{ ...daf, reminders: [everyDay, fridays] }], () => ({ doneDates }), morning, { windowDays: 7 }).map((n) => `${n.date}|${n.id.split('|')[2]}`);

      it('keeps the usual time on other days and uses the chosen time on the chosen day', () => {
        // 6 Nov 2026 is a Friday.
        expect(plan()).toEqual(['2026-11-01|all', '2026-11-02|all', '2026-11-03|all', '2026-11-04|all', '2026-11-05|all', '2026-11-06|fri', '2026-11-07|all']);
      });

      it('stays quiet on the chosen day once it is done, instead of falling back to the usual time', () => {
        expect(plan(['2026-11-06'])).not.toContain('2026-11-06|all');
        expect(plan(['2026-11-06']).some((x) => x.startsWith('2026-11-06'))).toBe(false);
      });

      it('lets two chosen-day rules on the same day both fire', () => {
        const two = { id: 'fri2', time: '18:00', onlyIfNotDone: false, days: [5] };
        const ids = planReminders([{ ...daf, reminders: [everyDay, fridays, two] }], () => ({}), morning, { windowDays: 7 }).filter((n) => n.date === '2026-11-06').map((n) => n.id.split('|')[2]);
        expect(ids).toEqual(['fri', 'fri2']);
      });
    });

    it('never fires on a chosen weekday the track does not run', () => {
      // `history` runs Sunday, Tuesday and Thursday.
      const track: StudyTrack = { ...history, reminders: [{ id: 'r', time: '21:00', onlyIfNotDone: false, days: [1, 3] }] };
      expect(planReminders([track], () => ({}), morning, { windowDays: 14 })).toEqual([]);
    });
  });

  it('addDays crosses month ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('fixed cycles', () => {
  it('every listed cycle yields material and an http link on an ordinary weekday', () => {
    for (const cycle of FIXED_CYCLES) {
      const t: StudyTrack = { ...daf, id: `t_${cycle}`, schedule: { kind: 'fixedCycle', cycle } };
      // Tuesday 10 November 2026; tolerate cycles that pause on some days by scanning a week.
      const dates = Array.from({ length: 7 }, (_, i) => addDays('2026-11-10', i));
      const s = dates.map((d) => sessionOn(t, d)).find(Boolean);
      expect(s, cycle).toBeTruthy();
      expect(s!.label.length, cycle).toBeGreaterThan(0);
      if (s!.builtinUrl) expect(resolveLink(t, s!), cycle).toMatch(/^https:/);
    }
  });

  it('leaves no English in the Hebrew labels', () => {
    for (const cycle of FIXED_CYCLES) {
      const t: StudyTrack = { ...daf, id: `t_${cycle}`, schedule: { kind: 'fixedCycle', cycle } };
      for (let i = 0; i < 1200; i++) {
        for (const d of [addDays('2026-11-10', i)]) {
          const s = sessionOn(t, d);
          if (s?.labelHe) expect(s.labelHe, `${cycle} ${d}`).not.toMatch(/[A-Za-z]{2,}/);
        }
      }
    }
  });

  it('gives the parasha of the coming Shabbat and can be limited to chosen days', () => {
    const t: StudyTrack = {
      ...daf,
      id: 't_p',
      schedule: { kind: 'fixedCycle', cycle: 'parasha', recurrence: { type: 'weekly', daysOfWeek: [4, 5] } },
    };
    expect(sessionOn(t, '2026-11-11')).toBeNull(); // Wednesday
    expect(sessionOn(t, '2026-11-12', { israel: true })!.label).toBe('Parashat Toldot');
    expect(sessionOn(t, '2026-11-13', { israel: true })!.labelHe).toContain('תּוֹלְדוֹת');
  });
});

describe('own-pace study', () => {
  const mishnah: StudyTrack = {
    ...base,
    id: 't_own',
    title: 'Mishnah',
    schedule: {
      kind: 'sequential',
      curriculum: 'mishnah',
      startDate: '2026-11-01',
      unitLabel: '',
      startUnit: 1,
      unitsPerSession: 1,
      recurrence: { type: 'flexible', times: 2, per: 'week' },
      advance: 'completion',
    },
    link: { provider: 'builtin' },
  };

  it('builds the Talmud and Mishnah lists from the calendar library', () => {
    const talmud = getCurriculum('talmud')!;
    expect(talmud.units).toHaveLength(2711);
    expect(talmud.sections[0]).toMatchObject({ name: 'Berachot', start: 1, count: 63 });
    expect(talmud.units.at(-1)).toMatchObject({ section: 'Niddah', ref: '73' });
    const m = getCurriculum('mishnah')!;
    expect(m.units).toHaveLength(4192);
    expect(m.sections).toHaveLength(63);
    expect(m.units[0]).toMatchObject({ section: 'Berakhot', ref: '1:1', sectionHe: 'ברכות', refHe: 'א, א' });
    expect(m.units.find((u) => u.ref === '9:5')?.refHe).toBe('ט, ה');
  });

  it('offers the next unit on any day and advances only when a session is completed', () => {
    expect(occurrence(mishnah.schedule, '2026-11-03')).toBe('optional');
    const first = sessionOn(mishnah, '2026-11-03')!;
    expect(first).toMatchObject({ label: 'Berakhot 1:1', optional: true });
    expect(resolveLink(mishnah, first)).toBe('https://www.sefaria.org/Mishnah_Berakhot.1.1?lang=bi');
    // A week later with nothing done, it is still the first mishna.
    expect(sessionOn(mishnah, '2026-11-10')!.label).toBe('Berakhot 1:1');
    const ctx = { doneDates: ['2026-11-03', '2026-11-05'] };
    expect(sessionOn(mishnah, '2026-11-03', ctx)!.label).toBe('Berakhot 1:1');
    expect(sessionOn(mishnah, '2026-11-05', ctx)!.label).toBe('Berakhot 1:2');
    expect(sessionOn(mishnah, '2026-11-20', ctx)!.label).toBe('Berakhot 1:3');
  });

  it('counts sessions against the weekly or monthly target', () => {
    const done = ['2026-11-03', '2026-11-05', '2026-11-08'];
    expect(periodProgress(mishnah.schedule, '2026-11-06', done)).toEqual({ done: 2, target: 2, per: 'week' });
    expect(periodProgress(mishnah.schedule, '2026-11-09', done)).toEqual({ done: 1, target: 2, per: 'week' });
    const monthly = { ...mishnah.schedule, recurrence: { type: 'flexible', times: 4, per: 'month' } } as StudyTrack['schedule'];
    expect(periodProgress(monthly, '2026-11-30', done)).toEqual({ done: 3, target: 4, per: 'month' });
    expect(periodProgress(chapters.schedule, '2026-11-06', done)).toBeNull();
  });

  it('continues from the last completed session when a fixed-day track is paced by completion', () => {
    const t: StudyTrack = {
      ...base,
      id: 't_daf',
      title: 'Daf',
      schedule: {
        kind: 'sequential',
        curriculum: 'talmud',
        startDate: '2026-11-01',
        unitLabel: '',
        startUnit: getCurriculum('talmud')!.sections.find((x) => x.name === 'Megillah')!.start,
        unitsPerSession: 1,
        recurrence: { type: 'weekly', daysOfWeek: [0, 3] },
        advance: 'completion',
      },
      link: { provider: 'builtin' },
    };
    expect(sessionOn(t, '2026-11-02')).toBeNull();
    expect(sessionOn(t, '2026-11-04')!.label).toBe('Megillah 2');
    expect(sessionOn(t, '2026-11-04', { doneDates: ['2026-11-01'] })!.label).toBe('Megillah 3');
    expect(sessionOn(t, '2026-11-04', { doneDates: ['2026-11-01'] })!.labelHe).toBe('מגילה ג׳');
  });

  it('stops reminding once the weekly target is met', () => {
    const t: StudyTrack = { ...mishnah, reminders: [{ id: 'r', time: '20:00', onlyIfNotDone: true }] };
    const now = toLocalDate('2026-11-03', 8, 0); // Tuesday
    const open = planReminders([t], () => ({ doneDates: ['2026-11-01'] }), now, { windowDays: 5 });
    expect(open.map((n) => n.date)).toEqual(['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
    const met = planReminders([t], () => ({ doneDates: ['2026-11-01', '2026-11-02'] }), now, { windowDays: 6 });
    // Nothing for the rest of this week; the new week (from Sunday the 8th) starts again.
    expect(met.map((n) => n.date)).toEqual(['2026-11-08']);
  });
});

describe('monthly recurrence', () => {
  const t: StudyTrack = {
    ...base,
    id: 't_month',
    title: 'Review',
    schedule: { kind: 'freeform', startDate: '2026-01-15', recurrence: { type: 'monthly', daysOfMonth: [1, 15, 31], calendar: 'gregorian' } },
    link: { provider: 'none' },
  };
  it('occurs on the chosen days and skips days a month lacks', () => {
    expect(sessionOn(t, '2026-01-15')!.sessionIndex).toBe(1);
    expect(sessionOn(t, '2026-01-31')!.sessionIndex).toBe(2);
    expect(sessionOn(t, '2026-02-01')!.sessionIndex).toBe(3);
    expect(sessionOn(t, '2026-02-15')!.sessionIndex).toBe(4);
    expect(sessionOn(t, '2026-02-28')).toBeNull();
    expect(sessionOn(t, '2026-03-01')!.sessionIndex).toBe(5);
    expect(sessionOn(t, '2027-01-01')!.sessionIndex).toBe(31);
  });
});

describe('Hebrew-month recurrence', () => {
  const t: StudyTrack = {
    ...base,
    id: 't_rc',
    title: 'Rosh Chodesh shiur',
    // 1 Kislev 5787 is 11 November 2026.
    schedule: { kind: 'freeform', startDate: '2026-11-01', recurrence: { type: 'monthly', daysOfMonth: [1, 30], calendar: 'hebrew' } },
    link: { provider: 'none' },
  };
  it('occurs on days of the Hebrew month, skipping day 30 in short months', () => {
    expect(sessionOn(t, '2026-11-10')!.sessionIndex).toBe(1); // 30 Cheshvan 5787
    expect(sessionOn(t, '2026-11-11')!.sessionIndex).toBe(2); // 1 Kislev
    expect(sessionOn(t, '2026-11-12')).toBeNull();
    const dates: string[] = [];
    for (let d = '2026-11-12'; d < '2027-03-01'; d = addDays(d, 1)) if (sessionOn(t, d)) dates.push(d);
    const indexes = dates.map((d) => sessionOn(t, d)!.sessionIndex);
    expect(indexes).toEqual(indexes.map((_, i) => i + 3));
    expect(dates.length).toBeGreaterThanOrEqual(4);
  });
});

describe('Hebrew links and extra resources', () => {
  it('sends Hebrew readers to the Hebrew edition', () => {
    const s = sessionOn(daf, '2026-11-11')!;
    expect(resolveLink(daf, s, 'he')).toBe('https://www.sefaria.org.il/Bekhorot.54a?lang=he');
    expect(resolveLink(daf, s, 'en')).toBe('https://www.sefaria.org/Bekhorot.54a?lang=bi');
    const parasha: StudyTrack = { ...daf, id: 'p', schedule: { kind: 'fixedCycle', cycle: 'parasha' } };
    const ps = sessionOn(parasha, '2026-11-12', { israel: true })!;
    expect(resolveLink(parasha, ps, 'he')).toBe('https://www.sefaria.org.il/Parashat_Toldot?lang=he');
    expect(resolveLink(parasha, ps, 'en')).toContain('hebcal.com');
    // A template pointing at Sefaria is localised too; other sites are left alone.
    const kitzur: StudyTrack = { ...chapters, link: { provider: 'template', urlTemplate: 'https://www.sefaria.org/Kitzur_Shulchan_Arukh.{firstUnit}?lang=bi' } };
    expect(resolveLink(kitzur, sessionOn(kitzur, '2026-11-01')!, 'he')).toBe('https://www.sefaria.org.il/Kitzur_Shulchan_Arukh.1?lang=he');
    expect(resolveLink(chapters, sessionOn(chapters, '2026-11-02')!, 'he')).toBe('https://example.org/book/3?d=2026-11-02');
  });

  it('resolves extra links per day and drops unsafe ones', () => {
    const t: StudyTrack = {
      ...daf,
      extraLinks: [
        { label: 'Audio', urlTemplate: 'https://example.org/shiur?daf={ref}&d={date}' },
        { label: 'Bad', urlTemplate: 'javascript:alert(1)' },
      ],
    };
    expect(resolveExtraLinks(t, sessionOn(t, '2026-11-11')!)).toEqual([
      { label: 'Audio', url: 'https://example.org/shiur?daf=Bekhorot.54a&d=2026-11-11' },
    ]);
  });
});

describe('calendar file', () => {
  it('writes one event with an alarm per reminder, folded and escaped', () => {
    const t: StudyTrack = { ...daf, reminders: [{ id: 'r1', time: '06:30', onlyIfNotDone: false }] };
    const plan = planReminders([t], () => ({}), toLocalDate('2026-11-10', 12, 0), { windowDays: 2, locale: 'he' });
    const ics = buildIcs(plan, 'דף יומי, קבענו', Date.UTC(2026, 10, 10));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1); // 10 Nov 06:30 already passed; only the 11th
    expect(ics).toContain('DTSTART:20261111T063000');
    expect(ics).toContain('TRIGGER:PT0M');
    expect(ics).toContain('UID:t_daf|2026-11-11|r1@az-kavanu');
    expect(ics).toContain('X-WR-CALNAME:דף יומי\\, קבענו');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Unfolding restores the whole summary, including multi-byte Hebrew.
    expect(ics.replace(/\r\n /g, '')).toContain('SUMMARY:Daf Yomi: בכורות');
  });

  it('turns a lone carriage return in a title into an escaped line break, not a new line', () => {
    const t: StudyTrack = { ...daf, title: 'a\rATTENDEE:mailto:x@example.org', reminders: [{ id: 'r1', time: '06:30', onlyIfNotDone: false }] };
    const plan = planReminders([t], () => ({}), toLocalDate('2026-11-10', 12, 0), { windowDays: 2, locale: 'en' });
    const ics = buildIcs(plan, 'x', Date.UTC(2026, 10, 10));
    expect(ics.replace(/\r\n /g, '')).not.toMatch(/\r(?!\n)/);
    expect(ics).not.toMatch(/^ATTENDEE:/m);
  });

  it('cannot be given extra properties through line breaks in a link', () => {
    const url = safe('https://example.org/x\r\nATTENDEE:mailto:x@example.org');
    const item = { id: 'a', fireAt: Date.UTC(2026, 10, 11), title: 't', body: 'b', url, trackId: 't', date: '2026-11-11' };
    const lines = buildIcs([item], 'c', Date.UTC(2026, 10, 10)).replace(/\r\n /g, '').split('\r\n');
    expect(lines.some((l) => l.startsWith('ATTENDEE'))).toBe(false);
    expect(lines).toContain('URL:https://example.org/xATTENDEE:mailto:x@example.org');
  });
});

describe('links the user attaches', () => {
  const cyc: StudyTrack = { ...daf, id: 'x', link: { provider: 'none' } };
  it('a custom link wins over everything and must be http(s)', () => {
    const s = { ...sessionOn(daf, '2026-11-11')!, customUrl: 'https://example.org/my-shiur' };
    expect(resolveLink(daf, s, 'he')).toBe('https://example.org/my-shiur');
    expect(resolveLink(cyc, { ...s, customUrl: 'javascript:alert(1)' })).toBeNull();
    expect(resolveLink(cyc, { ...s, customUrl: undefined })).toBeNull();
  });
});

describe('links to the user\'s own apps', () => {
  const track = (cycle: (typeof FIXED_CYCLES)[number]): StudyTrack => ({ ...daf, id: `t_${cycle}`, schedule: { kind: 'fixedCycle', cycle } });
  const urlsOn = (cycle: (typeof FIXED_CYCLES)[number], date: string) => resolveAppLinks(sessionOn(track(cycle), date, { israel: true }) ?? {}).map((l) => decodeURIComponent(l.url));

  it('opens the Daf Yomi page in the Talmud app and the Nach Yomi chapter in the Tanakh app', () => {
    expect(urlsOn('dafYomi', '2026-11-11')).toEqual(['https://shas-radar.vercel.app/#/daf/בכורות/54/a']);
    expect(urlsOn('dafWeekly', '2026-11-12')[0]).toMatch(/#\/daf\/נזיר\/\d+\/a$/);
    expect(urlsOn('dirshuAmudYomi', '2026-11-26')[0]).toMatch(/#\/daf\/סוכה\/21\/a$/);
    expect(urlsOn('nachYomi', '2026-11-26')[0]).toBe('https://ot-va-ot.vercel.app/#/read/יחזקאל/23');
    expect(urlsOn('929', '2026-11-26')[0]).toBe('https://ot-va-ot.vercel.app/#/read/מלכים ב/16');
    expect(urlsOn('psalms', '2026-11-26')[0]).toBe('https://ot-va-ot.vercel.app/#/read/תהילים/79');
    expect(urlsOn('tanakhYomi', '2026-11-26')[0]).toBe('https://ot-va-ot.vercel.app/#/read/שמואל א/26');
    // Vayishlach is read on 28 Nov; the link opens the week's page, which splits the portion into days, not one chapter.
    expect(urlsOn('parasha', '2026-11-26')).toEqual(['https://ot-va-ot.vercel.app/#/week']);
  });

  it('has no link for material the apps do not contain', () => {
    expect(urlsOn('perekYomi', '2026-11-11')).toEqual([]);
    expect(urlsOn('tanyaYomi', '2026-11-11')).toEqual([]);
  });

  it('opens the day of a halacha or mussar cycle in the same cycle of Helech va-Ruach', () => {
    const helech = 'https://helech-va-ruach.vercel.app/#/daily';
    expect(urlsOn('rambam1', '2026-11-26')).toEqual([`${helech}/rambam-1/2026-11-26`]);
    expect(urlsOn('rambam3', '2026-11-26')).toEqual([`${helech}/rambam-3/2026-11-26`]);
    expect(urlsOn('kitzurShulchanAruch', '2026-11-26')).toEqual([`${helech}/kitzur-shulchan-arukh/2026-11-26`]);
    expect(urlsOn('arukhHaShulchanYomi', '2026-11-26')).toEqual([`${helech}/arukh-hashulchan/2026-11-26`]);
    expect(urlsOn('shemiratHaLashon', '2026-11-26')).toEqual([`${helech}/shemirat-halashon/2026-11-26`]);
    expect(urlsOn('chofetzChaim', '2026-11-26')).toEqual([`${helech}/chafetz-chaim/2026-11-26`]);
    expect(urlsOn('seferHaMitzvot', '2026-11-26')).toEqual([`${helech}/sefer-hamitzvot/2026-11-26`]);
    expect(urlsOn('dirshuDafHalacha', '2026-11-26')).toEqual([`${helech}/dirshu-daf-halacha/2026-11-26`]);
  });

  it('opens the Mishna Yomi chapter in the Talmud app, narrowed to the day\'s mishnayot', () => {
    expect(urlsOn('mishnaYomi', '2026-11-28')).toEqual(['https://shas-radar.vercel.app/#/mishnah/משנה נגעים/4/3-4:4']);
    expect(urlsOn('mishnaYomi', '2026-03-10')).toEqual(['https://shas-radar.vercel.app/#/mishnah/משנה מעילה/2/1-2:2']);
  });

  it('every tractate in a full Mishna Yomi cycle has a link, including the two Hebcal spells differently', () => {
    const linked = new Set<string>();
    for (let i = 0; i < 2100; i += 1) {
      const s = sessionOn(track('mishnaYomi'), addDays('2020-01-05', i));
      if (!s) continue;
      expect(s.appRef, `${s.date} ${s.label}`).toBeTruthy();
      linked.add(resolveAppLinks(s)[0]!.url.split('/')[5]!);
    }
    expect(linked.size).toBe(63);
    expect(decodeURIComponent([...linked].find((u) => decodeURIComponent(u).endsWith('שבת')) ?? '')).toBe('משנה שבת');
    expect(decodeURIComponent([...linked].find((u) => decodeURIComponent(u).includes('מקו')) ?? '')).toBe('משנה מקואות');
  });

  it.each([
    { name: 'a tractate with vowel marks in the calendar library', tractate: 'שַׁבָּת', expected: 'משנה שבת' },
    { name: 'a tractate the Talmud app spells differently', tractate: 'מקוואות', expected: 'משנה מקואות' },
    { name: 'a plain tractate', tractate: 'ברכות', expected: 'משנה ברכות' },
  ])('mishnahRef maps $name to the Talmud app\'s name', ({ tractate, expected }) => {
    expect(mishnahRef(tractate, 3)).toEqual({ kind: 'mishnah', tractate: expected, chapter: 3 });
  });

  it.each([
    { name: 'two mishnayot in one chapter', first: '4:3', last: '4:4', same: true, expected: { mishnah: 3, to: { chapter: 4, mishnah: 4 } } },
    { name: 'two mishnayot over a chapter break', first: '4:13', last: '5:1', same: true, expected: { mishnah: 13, to: { chapter: 5, mishnah: 1 } } },
    { name: 'one mishna alone', first: '2:1', last: '2:1', same: true, expected: { mishnah: 1 } },
    { name: 'a day that runs into the next tractate', first: '14:8', last: '1:1', same: false, expected: { mishnah: 8, to: { chapter: 999, mishnah: 999 } } },
  ])('mishnahDayRef marks $name', ({ first, last, same, expected }) => {
    const chapter = Number(first.split(':')[0]);
    expect(mishnahDayRef('נגעים', first, last, same)).toEqual({ kind: 'mishnah', tractate: 'משנה נגעים', chapter, ...expected });
  });

  it.each([
    { name: 'a first that is not chapter:mishna', first: '4', last: '4:4' },
    { name: 'a last that is not chapter:mishna', first: '4:3', last: 'x' },
  ])('mishnahDayRef falls back to the whole chapter for $name', ({ first, last }) => {
    expect(mishnahDayRef('נגעים', first, last, true)).toEqual({ kind: 'mishnah', tractate: 'משנה נגעים', chapter: 4 });
  });

  it.each([
    { name: 'an unknown tractate', tractate: 'פיטום הקטורת', chapter: 1 },
    { name: 'chapter zero', tractate: 'ברכות', chapter: 0 },
    { name: 'a fractional chapter', tractate: 'ברכות', chapter: 1.5 },
  ])('mishnahRef gives no link for $name', ({ tractate, chapter }) => {
    expect(mishnahRef(tractate, chapter)).toBeNull();
  });

  it('own-pace Mishnah study links to the chapter being studied', () => {
    const negaim = getCurriculum('mishnah')!.sections.find((x) => x.name === 'Negaim')!;
    const t: StudyTrack = {
      ...base,
      id: 't_m',
      title: 'Mishnah',
      schedule: { kind: 'sequential', curriculum: 'mishnah', startDate: '2026-11-01', unitLabel: '', startUnit: negaim.start, unitsPerSession: 1, recurrence: { type: 'flexible', times: 2, per: 'week' }, advance: 'completion' },
      link: { provider: 'builtin' },
    };
    expect(resolveAppLinks(sessionOn(t, '2026-11-03', { doneDates: [] })!)[0]!.url).toBe(
      `https://shas-radar.vercel.app/#/mishnah/${encodeURIComponent('משנה נגעים')}/1/1`,
    );
  });

  it('every tractate Daf Yomi visits across a full cycle is in the Talmud app, bar the three it lacks', () => {
    const seen = new Set<string>();
    const missing = new Set<string>();
    for (let i = 0; i < 2800; i += 1) {
      const s = sessionOn(track('dafYomi'), addDays('2020-01-05', i));
      if (!s) continue;
      const he = s.labelHe!.replace(/[\u0591-\u05C7]/g, '').replace(/ דף .*$/, '');
      (s.appRef ? seen : missing).add(he);
    }
    expect(seen.size).toBe(37);
    for (const name of seen) expect(SHAS_TRACTATES.has(name)).toBe(true);
    expect([...missing].sort()).toEqual(['מדות', 'קינים', 'שקלים'].sort());
  });

  it('every Nach, 929 and Tanakh Yomi book, and every parasha, has a link', () => {
    for (const cycle of ['nachYomi', '929', 'tanakhYomi', 'psalms'] as const) {
      for (let i = 0; i < 1300; i += 3) {
        const s = sessionOn(track(cycle), addDays('2026-01-01', i));
        if (s) expect(s.appRef, `${cycle} ${s.date} ${s.label}`).toBeTruthy();
      }
    }
    for (const il of [true, false]) {
      for (let year = 5787; year <= 5790; year++) {
        const sedra = HebrewCalendar.getSedra(year, il);
        for (let d = new HDate(1, 7, year).abs(); d < new HDate(1, 7, year + 1).abs(); d += 7) {
          const r = sedra.lookup(d);
          if (!r.chag && r.parsha?.length) expect(parashaRef(r.parsha[0]!), `${year} ${r.parsha[0]}`).toBeTruthy();
        }
      }
    }
  });

  it('own-pace Talmud study links to the page being studied', () => {
    const t: StudyTrack = {
      ...base,
      id: 't_o',
      title: 'Daf',
      schedule: { kind: 'sequential', curriculum: 'talmud', startDate: '2026-11-01', unitLabel: '', startUnit: getCurriculum('talmud')!.sections.find((x) => x.name === 'Megillah')!.start, unitsPerSession: 1, recurrence: { type: 'flexible', times: 2, per: 'week' }, advance: 'completion' },
      link: { provider: 'builtin' },
    };
    expect(resolveAppLinks(sessionOn(t, '2026-11-03', { doneDates: ['2026-11-01'] })!)[0]!.url).toBe(
      `https://shas-radar.vercel.app/#/daf/${encodeURIComponent('מגילה')}/3/a`,
    );
  });

  it('own-pace Talmud study of several dafim a session links to the first daf and names the last', () => {
    const megillah = getCurriculum('talmud')!.sections.find((x) => x.name === 'Megillah')!;
    const t: StudyTrack = {
      ...base,
      id: 't_o2',
      title: 'Daf',
      schedule: { kind: 'sequential', curriculum: 'talmud', startDate: '2026-11-01', unitLabel: '', startUnit: megillah.start, unitsPerSession: 2, recurrence: { type: 'flexible', times: 2, per: 'week' }, advance: 'completion' },
      link: { provider: 'builtin' },
    };
    expect(resolveAppLinks(sessionOn(t, '2026-11-03', { doneDates: ['2026-11-01'] })!)[0]!.url).toBe(
      `https://shas-radar.vercel.app/#/daf/${encodeURIComponent('מגילה')}/4/a-5`,
    );
  });

  it.each([
    { name: 'two dafim', toDaf: 3, expected: { toDaf: 3 } },
    { name: 'one daf (the last is the first)', toDaf: 2, expected: {} },
    { name: 'a last daf before the first', toDaf: 1, expected: {} },
    { name: 'a fractional last daf', toDaf: 3.5, expected: {} },
  ])('talmudRef with $name', ({ toDaf, expected }) => {
    expect(talmudRef('ברכות', 2, 'a', toDaf)).toEqual({ kind: 'talmud', tractate: 'ברכות', daf: 2, amud: 'a', ...expected });
  });

  it('carries the track and day when asked, and reads them back from the done hash', () => {
    const origin = { trackId: 't_a b', date: '2026-11-28' };
    expect(resolveAppLinks({ appRef: { kind: 'talmud', tractate: 'ברכות', daf: 2, amud: 'a' } }, origin)[0]!.url).toBe(
      `https://shas-radar.vercel.app/?kavanu=t_a%20b&day=2026-11-28#/daf/${encodeURIComponent('ברכות')}/2/a`,
    );
    expect(resolveAppLinks({ appRef: { kind: 'tanakh', book: 'בראשית', chapter: 1 } }, origin)[0]!.url).toBe(
      `https://ot-va-ot.vercel.app/?kavanu=t_a%20b&day=2026-11-28#/read/${encodeURIComponent('בראשית')}/1`,
    );
    expect(resolveAppLinks({ appRef: { kind: 'week' } }, origin)[0]!.url).toBe('https://ot-va-ot.vercel.app/?kavanu=t_a%20b&day=2026-11-28#/week');
    expect(resolveAppLinks({ appRef: { kind: 'mishnah', tractate: 'משנה ברכות', chapter: 2 } }, origin)[0]!.url).toBe(
      `https://shas-radar.vercel.app/?kavanu=t_a%20b&day=2026-11-28#/mishnah/${encodeURIComponent('משנה ברכות')}/2`,
    );
    expect(resolveAppLinks({ appRef: { kind: 'study', cycle: 'rambam-1', date: '2026-11-28' } }, origin)[0]!.url).toBe(
      'https://helech-va-ruach.vercel.app/?kavanu=t_a%20b&day=2026-11-28#/daily/rambam-1/2026-11-28',
    );
    expect(parseDoneHash('#done=t_a%20b&day=2026-11-28')).toEqual(origin);
  });

  it('says when the day is one side of the daf, so the other side is not marked learned there', () => {
    const origin = { trackId: 't1', date: '2026-11-26' };
    const linkOf = (cycle: 'dirshuAmudYomi' | 'dafYomi') => {
      const session = sessionOn(track(cycle), '2026-11-26');
      return new URL(resolveAppLinks(session!, origin)[0]!.url).search;
    };

    expect(linkOf('dirshuAmudYomi')).toBe('?kavanu=t1&day=2026-11-26&side=1');
    expect(linkOf('dafYomi')).toBe('?kavanu=t1&day=2026-11-26');
  });

  it.each(['', '#join=abc', '#done=&day=2026-11-28', '#done=t_1&day=28-11-2026', '#done=%E0%A4%A&day=2026-11-28', '#done=t_1&day=2026-11-28&x=1', '#done=t_1&day=2026-02-30', '#done=t_1&day=2026-13-01'])(
    'ignores a hash that is not a well-formed done: %s',
    (hash) => {
      expect(parseDoneHash(hash)).toBeNull();
    },
  );
});

describe('calendar events with recurrence', () => {
  const spec = (repeat: Parameters<typeof rruleOf>[0], extra = {}) => ({
    uid: 'e1',
    title: 'Daf Yomi, בכורות',
    description: 'Study; with a partner',
    url: 'https://www.sefaria.org.il/Bekhorot.54a?lang=he',
    date: '2026-11-11', // Wednesday
    start: '06:30',
    end: '07:15',
    repeat,
    alarmMinutes: 15,
    ...extra,
  });

  it.each<[string, Parameters<typeof rruleOf>[0], string | undefined]>([
    ['a one-off event', { freq: 'none', end: { type: 'never' } }, undefined],
    ['a weekly event', { freq: 'weekly', days: [3], end: { type: 'count', count: 4 } }, 'FREQ=WEEKLY;BYDAY=WE;COUNT=4'],
  ])('describes %s for the phone\'s own calendar app', (_name, repeat, rrule) => {
    const event = deviceCalendarEvent(spec(repeat));
    expect(event).toEqual({
      title: 'Daf Yomi, בכורות',
      description: 'Study; with a partner\n\nhttps://www.sefaria.org.il/Bekhorot.54a?lang=he',
      begin: toLocalDate('2026-11-11', 6, 30).getTime(),
      end: toLocalDate('2026-11-11', 7, 15).getTime(),
      ...(rrule ? { rrule } : {}),
    });
  });

  it('writes RRULEs for daily, weekly, monthly and bounded repeats', () => {
    expect(rruleOf({ freq: 'none', end: { type: 'never' } })).toBeNull();
    expect(rruleOf({ freq: 'daily', end: { type: 'never' } })).toBe('FREQ=DAILY');
    expect(rruleOf({ freq: 'weekly', days: [4, 0, 2], end: { type: 'count', count: 10 } })).toBe('FREQ=WEEKLY;BYDAY=SU,TU,TH;COUNT=10');
    // UNTIL is in UTC (RFC 5545, since the start is a fixed time): the end of that day where the person is.
    const endOfDay = new Date(toLocalDate('2027-06-30', 23, 59).getTime() + 59_000);
    const utc = endOfDay.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    expect(rruleOf({ freq: 'monthly', monthDays: [15, 1], end: { type: 'until', date: '2027-06-30' } })).toBe(`FREQ=MONTHLY;BYMONTHDAY=1,15;UNTIL=${utc}`);
  });

  it.each<[string, Parameters<typeof rruleOf>[0], string]>([
    ['every 2 days', { freq: 'daily', interval: 2, end: { type: 'never' } }, 'FREQ=DAILY;INTERVAL=2'],
    ['every 2 weeks on Sunday and Wednesday', { freq: 'weekly', interval: 2, days: [3, 0], end: { type: 'never' } }, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,WE'],
    ['every 3 months on the 1st', { freq: 'monthly', interval: 3, monthDays: [1], end: { type: 'count', count: 4 } }, 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1;COUNT=4'],
    ['an interval of 1, which is the default', { freq: 'weekly', interval: 1, days: [1], end: { type: 'never' } }, 'FREQ=WEEKLY;BYDAY=MO'],
  ])('writes an interval: %s', (_name, repeat, rule) => {
    expect(rruleOf(repeat)).toBe(rule);
  });

  it('puts one event per time of day in a single calendar file', () => {
    const repeat = { freq: 'daily', end: { type: 'never' } } as const;
    const ics = eventsIcs([spec(repeat, { uid: 'e1|07:00', start: '07:00', end: undefined }), spec(repeat, { uid: 'e1|21:00', start: '21:00', end: undefined })], Date.UTC(2026, 10, 1));
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART:20261111T070000');
    expect(ics).toContain('DTSTART:20261111T210000');
  });

  it('starts on the first day the rule actually produces', () => {
    expect(firstOccurrence({ date: '2026-11-11', repeat: { freq: 'weekly', days: [0, 2], end: { type: 'never' } } })).toBe('2026-11-15');
    expect(firstOccurrence({ date: '2026-11-11', repeat: { freq: 'monthly', monthDays: [1], end: { type: 'never' } } })).toBe('2026-12-01');
    expect(firstOccurrence({ date: '2026-11-11', repeat: { freq: 'none', end: { type: 'never' } } })).toBe('2026-11-11');
  });

  it('follows a track\'s schedule when a calendar can express it', () => {
    expect(repeatFromRecurrence({ type: 'weekly', daysOfWeek: [0, 3] })).toMatchObject({ freq: 'weekly', days: [0, 3] });
    expect(repeatFromRecurrence({ type: 'flexible', times: 2, per: 'week' })).toBeNull();
    expect(repeatFromRecurrence({ type: 'monthly', daysOfMonth: [1], calendar: 'hebrew' })).toBeNull();
  });

  it('builds a valid calendar file with alarm, escaped text and folded lines', () => {
    const ics = eventIcs(spec({ freq: 'weekly', days: [3], end: { type: 'never' } }), Date.UTC(2026, 10, 1));
    const flat = ics.replace(/\r\n /g, '');
    expect(flat).toContain('DTSTART:20261111T063000');
    expect(flat).toContain('DTEND:20261111T071500');
    expect(flat).toContain('RRULE:FREQ=WEEKLY;BYDAY=WE');
    expect(flat).toContain('SUMMARY:Daf Yomi\\, בכורות');
    expect(flat).toContain('DESCRIPTION:Study\\; with a partner\\n\\nhttps://www.sefaria.org.il/Bekhorot.54a?lang=he');
    expect(flat).toContain('TRIGGER:-PT15M');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(eventIcs(spec({ freq: 'none', end: { type: 'never' } }, ), 0)).not.toContain('RRULE');
    expect(eventIcs(spec({ freq: 'none', end: { type: 'never' } }, ), 0)).toContain('PT15M');
    expect(eventIcs({ ...spec({ freq: 'none', end: { type: 'never' } }), alarmMinutes: null }, 0)).not.toContain('VALARM');
  });

  it('builds a Google Calendar link carrying the details and the recurrence', () => {
    const u = new URL(googleCalendarUrl(spec({ freq: 'daily', end: { type: 'never' } })));
    expect(u.origin + u.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(u.searchParams.get('action')).toBe('TEMPLATE');
    expect(u.searchParams.get('text')).toBe('Daf Yomi, בכורות');
    expect(u.searchParams.get('dates')).toBe('20261111T063000/20261111T071500');
    expect(u.searchParams.get('recur')).toBe('RRULE:FREQ=DAILY');
    expect(u.searchParams.get('details')).toContain('Bekhorot.54a');
  });

  it('gives an event without an end time a default length', () => {
    const ics = eventIcs(spec({ freq: 'none', end: { type: 'never' } }, { end: undefined }), 0);
    expect(ics).toContain('DTEND:20261111T070000');
  });
});

describe('unitsPerSessionToFinish', () => {
  const start = '2026-11-01'; // a Sunday
  it.each([
    ['daily, 30 units in 30 days', 30, { type: 'daily' }, '2026-11-30', 1],
    ['daily, rounds up', 31, { type: 'daily' }, '2026-11-30', 2],
    ['weekly on two days, four weeks', 40, { type: 'weekly', daysOfWeek: [0, 3] }, '2026-11-28', 5],
    ['monthly on the 1st and 15th over two months', 8, { type: 'monthly', daysOfMonth: [1, 15], calendar: 'gregorian' }, '2026-12-31', 2],
    ['flexible 3 a week over two weeks', 12, { type: 'flexible', times: 3, per: 'week' }, '2026-11-14', 2],
    ['finishing on the start day is one session', 7, { type: 'daily' }, start, 7],
  ] satisfies [string, number, Recurrence, string, number][])('%s', (_name, units, recurrence, finishBy, expected) => {
    expect(unitsPerSessionToFinish(units, recurrence, start, finishBy)).toBe(expected);
  });

  it('gives nothing when no session falls before the finish date', () => {
    expect(unitsPerSessionToFinish(5, { type: 'weekly', daysOfWeek: [6] }, start, '2026-11-05')).toBeNull();
    expect(unitsPerSessionToFinish(5, { type: 'daily' }, start, '2026-10-31')).toBeNull();
  });
});
