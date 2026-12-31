// A picture of an idea, not app code: the real app with a month filter drawn over it.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { connectFakeDrive } from './fake-drive';

test.skip(({ isMobile }) => !isMobile, 'phone pictures');
test.use({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
interface Day { label: string; forms: string[]; book: string }
interface Item { track: { id: string; title: string; color: string }; days: Record<string, Day> }
const ALL = JSON.parse(readFileSync('e2e/tracks.json', 'utf8')) as Item[];
for (const item of ALL) for (const day of Object.values(item.days)) day.forms = day.forms.map((f) => f.replace(/^(\S+):(\S+)–\1:(\S+)$/, '$1:$2–$3'));
for (const day of Object.values(ALL[0]!.days)) day.forms = [...new Set([day.forms[0]!, day.forms[0]!.split('–')[0]!])];
const FOUR = ALL.slice(0, 4);
ALL.at(-1)!.track.color = '#6b7280';
const TODAY = '2027-01-26';
const hlc = `${'1'.padStart(15, '0')}-00000-seed`;
const MISSED: Record<string, string[]> = { g: ['2027-01-13', '2027-01-20', TODAY], m: ['2027-01-12', '2027-01-16', '2027-01-21', TODAY], h: ['2027-01-10', '2027-01-19', '2027-01-24'], e: ['2027-01-14', TODAY], r: ['2027-01-15', TODAY], t: [TODAY] };
function docs(list: Item[], size: string) {
  const byYear: Record<string, Record<string, unknown>> = { 2026: {}, 2027: {} };
  for (const { track, days } of list) for (const date of Object.keys(days)) if (date <= TODAY && !MISSED[track.id]?.includes(date)) byYear[date.slice(0, 4)]![`${track.id}|${date}`] = { done: true, hlc };
  return { tracks: { schemaVersion: 6, records: Object.fromEntries(list.map((x) => [x.track.id, { ...x.track, hlc }])) }, settings: { schemaVersion: 1, records: { textSize: { value: size, hlc } } }, 'progress-2026': { schemaVersion: 1, records: byYear['2026'] }, 'progress-2027': { schemaVersion: 1, records: byYear['2027'] } };
}
async function open(page: Page, list: Item[], size = 'normal') {
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00Z`));
  await page.addInitScript(() => localStorage.setItem('azk.tourSeen', '1'));
  await connectFakeDrive(page, docs(list, size));
  await page.goto('/');
  await expect(page.locator('.session').first()).toBeVisible();
  const later = page.getByRole('button', { name: /Not now|לא עכשיו/ });
  if (await later.isVisible()) await later.click();
  await page.locator('.topbar .icon-btn').click();
  await page.getByRole('button', { name: 'עברית', exact: true }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await page.locator('.tabs .tab').nth(0).click();
  await expect(page.locator('.month')).toBeVisible();
  await page.addStyleTag({ content: `
    .track-filter { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; }
    .track-filter button { display: inline-flex; align-items: center; gap: 7px; min-height: 36px; max-width: 11.5rem; padding: 4px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--text); font-size: .88rem; font-weight: 500; }
    .track-filter button span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .track-filter i { width: 9px; height: 9px; flex: none; border-radius: 50%; background: var(--track); }
    .track-filter [aria-pressed='true'] { --c: var(--track, var(--accent)); border-color: var(--c); box-shadow: inset 0 0 0 1px var(--c); background: color-mix(in srgb, var(--c) 12%, var(--surface)); color: var(--c); font-weight: 600; }
    .track-filter .more { border-style: dashed; color: var(--muted); }
    .cell .daf { display: block; width: 100%; padding: 2px 0; border-radius: 6px; font: 600 .75rem/1.3 var(--font-sans); text-align: center; background: color-mix(in srgb, var(--track) 13%, var(--surface)); color: var(--track); }
    .cell .daf.filled { background: var(--track); color: #fff; }
    .cell.other .daf { opacity: .55; }
    .month .cell.one { padding-inline: 0; }
    .month .cell.one.is-selected { box-shadow: none; } .month .cell.one.is-selected::after { content: ''; position: absolute; inset: 0; border: 2px solid var(--accent); border-radius: inherit; pointer-events: none; }
    .month .cell.one.is-selected .daf { width: calc(100% - 8px); letter-spacing: -.01em; }
    .month-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0 0 6px; } .month-legend strong { color: var(--text); font-weight: 600; }
    .month-legend span { display: inline-flex; align-items: center; gap: 4px; }
    .shell { padding-bottom: 400px; }
    .month-legend i { width: 22px; height: 14px; border-radius: 4px; background: color-mix(in srgb, var(--track) 13%, var(--surface)); }
    .month-legend i.filled { background: var(--track); }
    .pm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 12px 0 10px; flex-wrap: wrap; }
    .pm-title { margin: 0 0 8px; font: 600 1.1rem var(--font-serif); text-align: center; }
    .pm { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
    .pm .weekday { padding: 2px 0; }
    .pm-day { display: grid; align-content: center; justify-items: center; min-height: 50px; padding: 0; border-radius: 8px; line-height: 1.25; background: none; border: 1px solid transparent; }
    .pm-day b { font: 500 .72rem/1.3 var(--font-sans); color: var(--muted); }
    .pm-day strong { font: 600 .78rem/1.3 var(--font-sans); white-space: nowrap; }
    .pm-day.done { background: var(--ok); color: #fff; } .pm-day.done b { color: #fff; opacity: .9; }
    .pm-day.missed { border: 1.5px solid var(--danger); } .pm-day.due { border: 2px solid var(--ok); }
  
    .strips { display: grid; gap: 2px; width: 100%; }
    .strip { display: block; height: 1.05rem; overflow: hidden; border-radius: 4px; font: 600 .68rem/1.05rem var(--font-sans); text-align: center; white-space: nowrap; background: color-mix(in srgb, var(--track) 14%, var(--surface)); color: color-mix(in srgb, var(--track) 85%, #000); }
    .strip.filled { background: var(--track); color: #fff; }
    .strip.rest { background: none; color: var(--muted); font-weight: 500; }
    .cell.other .strip { opacity: .5; }
    .month .cell.many { padding: 4px 1px; justify-content: flex-start; } .month .cell.many.is-selected { padding-inline: 3px; }
    .cell .daf small { display: block; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .64rem; font-weight: 500; line-height: 1.25; }
    .day-line { margin: 0 0 8px; padding: 8px 12px; border-radius: 8px; background: color-mix(in srgb, var(--track) 9%, var(--surface)); font-size: .92rem; } .day-line strong { color: color-mix(in srgb, var(--track) 85%, #000); }
    .pm-day strong { white-space: normal; text-align: center; } .pm-day.picked { outline: 2px solid var(--text); outline-offset: 1px; }
` });
}
const draw = (page: Page, list: Item[], chosen: string | null) => page.evaluate(([items, on, today]) => {
  const bar = document.createElement('div');
  bar.className = 'track-filter';
  const add = (title: string, pressed: boolean, color?: string) => {
    const b = document.createElement('button');
    b.setAttribute('aria-pressed', String(pressed));
    if (color) { b.style.setProperty('--track', color); b.append(document.createElement('i')); }
    const s = document.createElement('span'); s.textContent = title; b.append(s); bar.append(b);
    return b;
  };
  const first = add('הכול', on === null);
  const buttons = items.map((x) => add(x.track.title, x.track.id === on, x.track.color));
  document.querySelector('.month-controls')!.after(bar);
  const row = (b: HTMLElement) => Math.round((b.offsetTop - first.offsetTop) / (first.offsetHeight + 8));
  if (buttons.some((b) => row(b) > 1)) {
    const more = add('', false); more.className = 'more';
    let hidden = 0;
    do { hidden++; buttons.pop()!.remove(); more.querySelector('span')!.textContent = `עוד ${hidden}`; } while (row(more) > 1);
  }
  const span = (cls: string, text: string, color?: string) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; if (color) s.style.setProperty('--track', color); return s; };
  /** The fullest form that fits in the box, or none. */
  const fit = (box: HTMLElement, forms: string[]) => {
    const width = (text: string) => { box.textContent = text; const r = document.createRange(); r.selectNodeContents(box); return r.getBoundingClientRect().width; };
    const good = forms.find((f) => width(f) <= box.clientWidth - 1);
    box.textContent = good ?? '';
    return good;
  };
  const stats: Record<string, number> = {};
  const miss: string[] = [];
  let book = '';
  for (const cell of document.querySelectorAll<HTMLElement>('.month .cell')) {
    const date = cell.dataset['date']!;
    const dots = [...cell.querySelectorAll<HTMLElement>('.dot')];
    const todays = items.filter((x) => x.days[date]);
    // The app draws the dots by its own order, so a done day is read from the colour.
    const done = (x: (typeof items)[number]) => dots.some((d) => d.style.getPropertyValue('--track').trim() === x.track.color && d.classList.contains('filled'));
    cell.querySelector('.dots')!.remove();
    if (on) {
      const item = todays.find((x) => x.track.id === on);
      if (!item) continue;
      const day = item.days[date]!;
      cell.classList.add('one');
      const s = span(`daf${done(item) ? ' filled' : ''}`, day.forms[0]!, item.track.color);
      if (day.book && day.book !== book) { const name = document.createElement('small'); name.textContent = day.book; s.prepend(name); }
      book = day.book;
      cell.append(s);
      if (s.scrollWidth > s.clientWidth) s.style.fontSize = '.62rem';
      if (s.scrollWidth > s.clientWidth) miss.push(day.forms[0]!);
      continue;
    }
    cell.classList.add('many');
    const box = document.createElement('span'); box.className = 'strips'; cell.append(box);
    const shown = todays.length > 4 ? todays.slice(0, 3) : todays;
    for (const x of shown) {
      const s = span(`strip${done(x) ? ' filled' : ''}`, '', x.track.color); box.append(s);
      const forms = x.days[date]!.forms;
      const got = fit(s, forms);
      const key = `${x.track.id} ${got === undefined ? 'empty' : `form ${forms.indexOf(got) + 1}`}`; stats[key] = (stats[key] ?? 0) + 1;
      if (got === undefined) miss.push(forms[0]!);
    }
    if (todays.length > 4) box.append(span('strip rest', `+${todays.length - 3}`));
  }
  if (on) {
    const item = items.find((x) => x.track.id === on)!;
    const line = document.createElement('p'); line.className = 'day-line'; line.style.setProperty('--track', item.track.color);
    line.innerHTML = `<strong>היום:</strong> ${item.days[today]!.label}`;
    const legend = document.createElement('p'); legend.className = 'muted small month-legend'; legend.style.setProperty('--track', item.track.color);
    legend.innerHTML = '<span><i class="filled"></i>למדתי</span><span><i></i>עוד לא</span>';
    bar.after(line, legend);
  } else {
    const legend = document.createElement('p'); legend.className = 'muted small month-legend'; legend.style.setProperty('--track', '#585a62');
    legend.innerHTML = '<span><i class="filled"></i>למדתי</span><span><i></i>עוד לא</span>';
    bar.after(legend);
  }
  return { height: document.querySelector<HTMLElement>('.month')!.offsetHeight, stats, miss: miss.slice(0, 8), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
}, [list, chosen, TODAY] as const);
const toMonth = async (page: Page) => { await page.evaluate(() => { const m = document.querySelector('.month')!; const h = document.querySelector('.topbar')!.getBoundingClientRect().height; window.scrollTo(0, m.getBoundingClientRect().top + window.scrollY - h - 4); }); await page.waitForTimeout(300); };
const cases: [string, Item[], string | null, string, [number, number]][] = [
  ['all', FOUR, null, 'normal', [390, 1000]], ['all9', ALL, null, 'normal', [390, 1000]], ['all-narrow', FOUR, null, 'larger', [320, 1200]], ['all-360', FOUR, null, 'normal', [360, 1000]],
  ['mishna', FOUR, 'm', 'normal', [390, 1000]], ['lessons', FOUR, 'e', 'normal', [390, 1000]], ['halacha', FOUR, 'h', 'normal', [390, 1000]], ['parasha', ALL, 'p', 'normal', [390, 1000]], ['rambam', ALL, 'r', 'normal', [390, 1000]],
];
for (const [name, list, on, size, [width, height]] of cases) test(name, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page, list, size);
  await page.waitForTimeout(300);
  console.log('CASE', name, JSON.stringify(await draw(page, list, on)));
  await toMonth(page);
  await page.screenshot({ path: `shots/s-${name}.png` });
});
for (const id of ['e', 'm'] as const) test(`progress ${id}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await open(page, FOUR);
  const item = FOUR.find((x) => x.track.id === id)!;
  await page.locator('.tabs .tab').nth(1).click();
  await page.getByRole('button', { name: 'התקדמות' }).or(page.getByRole('tab', { name: 'התקדמות' })).first().click();
  await page.locator('.track-row', { hasText: item.track.title }).click();
  await expect(page.locator('.heatmap')).toBeVisible();
  await page.locator('.heatmap .hm').nth(-6).click();
  await expect(page.locator('.day-info')).toBeVisible();
  const out = await page.evaluate(([days, today]) => {
    const map = document.querySelector<HTMLElement>('.heatmap')!;
    const squares = [...map.querySelectorAll<HTMLElement>('.hm')];
    const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
    const state = new Map(squares.map((s, i) => [plus(today, i - squares.length + 1), /hm-(\w+)/.exec(s.className)?.[1] ?? 'off']));
    const letters = ['', 'א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ז׳', 'ח׳', 'ט׳', 'י׳', 'י״א', 'י״ב', 'י״ג', 'י״ד', 'ט״ו', 'ט״ז', 'י״ז', 'י״ח', 'י״ט', 'כ׳', 'כ״א', 'כ״ב', 'כ״ג', 'כ״ד', 'כ״ה', 'כ״ו', 'כ״ז', 'כ״ח', 'כ״ט', 'ל׳'];
    const start = '2027-01-09';
    const cells = Array.from({ length: new Date(`${start}T00:00:00Z`).getUTCDay() }, () => '<span></span>');
    for (let n = 1; n <= 30; n++) {
      const date = plus(start, n - 1);
      const text = date > today ? '' : days[date]?.forms[0] ?? '';
      cells.push(`<button class="pm-day ${date > today ? 'off' : state.get(date) ?? 'off'}${date === plus(today, -5) ? ' picked' : ''}"><b>${letters[n]}</b>${text && `<strong>${text}</strong>`}</button>`);
    }
    const box = document.createElement('div');
    box.innerHTML = `<div class="pm-head"><div class="segmented" role="group"><button aria-pressed="true">חודש</button><button aria-pressed="false">שנה</button></div>
      <div class="month-nav"><button class="btn icon"><span class="chev prev"></span></button><button class="pill">היום</button><button class="btn icon"><span class="chev next"></span></button></div></div>
      <p class="pm-title">שבט תשפ״ז</p><div class="pm">${['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת'].map((d) => `<span class="weekday">${d}</span>`).join('')}${cells.join('')}</div>`;
    map.style.display = 'none'; map.after(box);
    window.scrollTo(0, 0);
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  }, [item.days, TODAY] as const);
  await page.waitForTimeout(300);
  console.log('CASE progress', id, out, await page.locator('.day-info').innerText());
  await page.screenshot({ path: `shots/s-progress-${id}.png` });
});
