// A picture of an idea, not app code: the real app with a month filter drawn over it.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { connectFakeDrive } from './fake-drive';

test.skip(({ isMobile }) => !isMobile, 'phone pictures');
test.use({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
const DAPIM = JSON.parse(readFileSync('e2e/dapim.json', 'utf8')) as Record<string, string>;
const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
const TODAY = '2027-01-26';
const cycle = (c: string) => ({ kind: 'fixedCycle', cycle: c });
const FOUR = [
  ['g', 'גמרא עם חזרות', '#3f4eb5', { kind: 'talmudReviews', startDate: '2026-12-31', order: { date: '2026-10-11', tractate: 'Sanhedrin' } }],
  ['m', 'משנה יומית', '#2a6b57', cycle('mishnaYomi')],
  ['h', 'הלכה יומית', '#c4541c', cycle('kitzurShulchanAruch')],
  ['e', 'אנגלית', '#7a3e9d', { kind: 'freeform', startDate: '2026-12-31', recurrence: { type: 'weekly', daysOfWeek: [0, 2, 4] } }],
] as const;
const MORE = [
  ['r', 'רמב״ם, שלושה פרקים ביום', '#1d69a6', cycle('rambam3')],
  ['n', 'שמירת הלשון עם הקבוצה של יום שלישי בערב', '#8a4b22', cycle('shemiratHaLashon')],
  ['t', 'תהילים', '#b52b2b', cycle('perekYomi')],
  ['c', 'חפץ חיים', '#4a6b34', cycle('chofetzChaim')],
  ['p', 'פייתון', '#3f4eb5', { kind: 'freeform', startDate: '2026-12-31', recurrence: { type: 'weekly', daysOfWeek: [1, 3] } }],
] as const;
const days = (from: string, to: string) => { const out: string[] = []; for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(+d + 864e5)) out.push(d.toISOString().slice(0, 10)); return out; };
const MISSED: Record<string, string[]> = { g: ['2027-01-13', '2027-01-20', '2027-01-26'], m: ['2027-01-12', '2027-01-16', '2027-01-21', '2027-01-26'], h: ['2027-01-10', '2027-01-19', '2027-01-24'], e: ['2027-01-14', '2027-01-26'] };
function docs(list: readonly (readonly [string, string, string, unknown])[], size = 'normal') {
  const records: Record<string, unknown> = {};
  const byYear: Record<string, Record<string, unknown>> = { 2026: {}, 2027: {} };
  for (const [id, title, color, schedule] of list) {
    records[id] = { id, title, color, schedule, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: hlc(1) };
    for (const date of days('2026-12-31', TODAY)) {
      if (MISSED[id]?.includes(date) || (id === 'e' && ![0, 2, 4].includes(new Date(date).getUTCDay()))) continue;
      byYear[date.slice(0, 4)]![`${id}|${date}`] = { trackId: id, date, done: true, doneAt: `${date}T18:00:00.000Z`, hlc: hlc(1) };
    }
  }
  return { tracks: { schemaVersion: 6, records }, settings: { schemaVersion: 1, records: { textSize: { value: size, hlc: hlc(1) } } }, 'progress-2026': { schemaVersion: 1, records: byYear['2026'] }, 'progress-2027': { schemaVersion: 1, records: byYear['2027'] } };
}
async function open(page: Page, list: Parameters<typeof docs>[0], size?: string, today = TODAY) {
  await page.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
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
  ` });
}
type Chip = { id: string; title: string; color: string };
const chips = (list: readonly (readonly [string, string, string, unknown])[]): Chip[] => list.map(([id, title, color]) => ({ id, title, color }));
/** Draws the buttons, two rows at most, and with a track chosen its material in every day. */
const filter = (page: Page, list: Chip[], chosen: string | null, dapim: Record<string, string>, gereshayim = false) => page.evaluate(([tracks, on, material, full]) => {
  const bar = document.createElement('div');
  bar.className = 'track-filter';
  const add = (title: string, pressed: boolean, color?: string) => {
    const b = document.createElement('button');
    b.setAttribute('aria-pressed', String(pressed));
    if (color) { b.style.setProperty('--track', color); b.append(document.createElement('i')); }
    const s = document.createElement('span'); s.textContent = title; b.append(s); bar.append(b);
    return b;
  };
  add('הכול', on === null);
  const list2 = tracks.map((x) => add(x.title, x.id === on, x.color));
  document.querySelector('.month-controls')!.after(bar);
  const row = (b: HTMLElement) => Math.round((b.offsetTop - bar.offsetTop - (bar.firstElementChild as HTMLElement).offsetTop + bar.offsetTop) / 40);
  if (list2.some((b) => row(b) > 1)) {
    const more = add('', false); more.className = 'more';
    let hidden = 0;
    const last = [...list2];
    do { hidden++; last.pop()!.remove(); more.querySelector('span')!.textContent = `עוד ${hidden}`; } while (row(more) > 1);
  }
  if (!on) return null;
  const track = tracks.find((x) => x.id === on)!;
  const cells = [...document.querySelectorAll<HTMLElement>('.month .cell')];
  const wide: string[] = [];
  for (const cell of cells) {
    const date = cell.dataset['date']!;
    const dots = cell.querySelector('.dots')!;
    const done = [...dots.querySelectorAll<HTMLElement>('.dot')].some((d) => d.style.getPropertyValue('--track').trim() === track.color && d.classList.contains('filled'));
    dots.remove();
    const text = material[date];
    if (!text) continue;
    cell.classList.add('one');
    const lines = (full ? text : text.replaceAll(/[״׳]/g, '')).split(', ');
    for (const line of lines) {
      const s = document.createElement('span');
      s.className = `daf${done ? ' filled' : ''}`; s.style.setProperty('--track', track.color); s.textContent = line; cell.append(s);
      const r = document.createRange(); r.selectNodeContents(s);
      const w = r.getBoundingClientRect().width;
      if (w > s.clientWidth - 2 || r.getClientRects().length > 1) wide.push(`${date} ${line} ${Math.round(w)}/${s.clientWidth} lines ${r.getClientRects().length}`);
    }
  }
  const legend = document.createElement('p');
  legend.className = 'muted small month-legend'; legend.style.setProperty('--track', track.color);
  legend.innerHTML = '<span><strong>סנהדרין,</strong> הדף של כל יום</span><span><i class="filled"></i>למדתי</span><span><i></i>עוד לא</span>';
  document.querySelector('.track-filter')!.after(legend);
  return { cell: cells[8]!.clientWidth, wide };
}, [list, chosen, dapim, gereshayim] as const);
const toMonth = (page: Page) => page.evaluate(() => { const m = document.querySelector('.month')!; const h = document.querySelector('.topbar')!.getBoundingClientRect().height; window.scrollTo(0, m.getBoundingClientRect().top + window.scrollY - h - 4); });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('all', async ({ page }) => {
  await open(page, FOUR); await filter(page, chips(FOUR), null, DAPIM); await toMonth(page); await page.waitForTimeout(300);
  console.log('ALL', await wide(page));
  await page.screenshot({ path: 'shots/m-all.png' });
});
for (const full of [false, true]) test(`one ${full}`, async ({ page }) => {
  await open(page, FOUR); console.log('ONE', full, JSON.stringify(await filter(page, chips(FOUR), 'g', DAPIM, full)), await wide(page)); await toMonth(page); await page.waitForTimeout(300);
  await page.screenshot({ path: `shots/m-one${full ? '-full' : ''}.png` });
});
test('ending month', async ({ page }) => {
  await open(page, FOUR, undefined, '2027-04-13'); console.log('END', JSON.stringify(await filter(page, chips(FOUR), 'g', DAPIM)), await wide(page)); await toMonth(page); await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/m-end.png' });
});
test('many', async ({ page }) => {
  const all = [...FOUR, ...MORE];
  await open(page, all); await filter(page, chips(all), null, DAPIM); await toMonth(page); await page.waitForTimeout(300);
  console.log('MANY', await wide(page));
  await page.screenshot({ path: 'shots/m-many.png' });
});
test('narrow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page, FOUR, 'larger'); console.log('NARROW', JSON.stringify(await filter(page, chips(FOUR), 'g', DAPIM)), await wide(page)); await toMonth(page); await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/m-narrow.png' });
});
test('progress', async ({ page }) => {
  await open(page, FOUR);
  await page.locator('.tabs .tab').nth(1).click();
  await page.getByRole('button', { name: 'התקדמות' }).or(page.getByRole('tab', { name: 'התקדמות' })).first().click();
  await page.locator('.track-row', { hasText: 'גמרא' }).click();
  await expect(page.locator('.heatmap')).toBeVisible();
  await page.screenshot({ path: 'shots/m-progress-now.png' });
  await page.evaluate(([dapim, today]) => {
    const map = document.querySelector('.heatmap')!;
    const squares = [...map.querySelectorAll<HTMLElement>('.hm')];
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const plus = (d: string, n: number) => iso(new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5));
    const state = new Map(squares.map((s, i) => [plus(today, i - squares.length + 1), /hm-(\w+)/.exec(s.className)?.[1] ?? 'off']));
    const letters = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב', 'יג', 'יד', 'טו', 'טז', 'יז', 'יח', 'יט', 'כ', 'כא', 'כב', 'כג', 'כד', 'כה', 'כו', 'כז', 'כח', 'כט', 'ל'];
    const first = '2027-01-09';
    const lead = new Date(`${first}T00:00:00Z`).getUTCDay();
    const cells = Array.from({ length: lead }, () => '<span></span>');
    for (let n = 1; n <= 30; n++) {
      const date = plus(first, n - 1);
      const s = date > today ? 'off' : state.get(date) ?? 'off';
      cells.push(`<button class="pm-day ${s}"><b>${letters[n]!.length === 1 ? `${letters[n]}׳` : `${letters[n]![0]}״${letters[n]![1]}`}</b>${date > today ? '' : `<strong>${(dapim[date] ?? '').replaceAll(/[״׳]/g, '')}</strong>`}</button>`);
    }
    const box = document.createElement('div');
    box.innerHTML = `<div class="pm-head"><div class="segmented" role="group"><button aria-pressed="true">חודש</button><button aria-pressed="false">שנה</button></div>
      <div class="month-nav"><button class="btn icon"><span class="chev prev"></span></button><button class="pill">היום</button><button class="btn icon"><span class="chev next"></span></button></div></div>
      <p class="pm-title">שבט תשפ״ז</p><div class="pm">${['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת'].map((d) => `<span class="weekday">${d}</span>`).join('')}${cells.join('')}</div>`;
    map.replaceWith(box);
  }, [DAPIM, TODAY] as const);
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  console.log('PROGRESS', await wide(page), JSON.stringify(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.pm-day')].filter((c) => c.scrollWidth > c.clientWidth || (c.querySelector('strong')?.getClientRects().length ?? 1) > 1).map((c) => c.textContent))));
  await page.screenshot({ path: 'shots/m-progress.png' });
  await page.evaluate(() => { const c = document.querySelector('.progress-card')!; window.scrollTo(0, c.getBoundingClientRect().top + window.scrollY - document.querySelector('.topbar')!.getBoundingClientRect().height - 12); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'shots/m-progress-2.png' });
});
