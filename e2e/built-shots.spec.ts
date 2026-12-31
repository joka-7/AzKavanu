// Pictures of the built app, not for merging. Nothing is drawn over it.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { connectFakeDrive } from './fake-drive';

test.skip(({ isMobile }) => !isMobile, 'phone pictures');
interface Item { track: { id: string; title: string; color: string }; days: Record<string, unknown> }
const ALL = JSON.parse(readFileSync('e2e/tracks.json', 'utf8')) as Item[];
ALL.at(-1)!.track.color = '#6b7280';
const FOUR = ALL.slice(0, 4);
const TODAY = '2027-01-26';
const hlc = `${'1'.padStart(15, '0')}-00000-seed`;
const MISSED: Record<string, string[]> = { g: ['2027-01-13', '2027-01-20', TODAY], m: ['2027-01-12', '2027-01-16', '2027-01-21', TODAY], h: ['2027-01-10', '2027-01-19', '2027-01-24'], e: ['2027-01-14', TODAY], r: ['2027-01-15', TODAY], t: [TODAY] };
function docs(list: Item[], size: string) {
  const byYear: Record<string, Record<string, unknown>> = { 2026: {}, 2027: {} };
  for (const { track, days } of list) for (const date of Object.keys(days)) if (date <= TODAY && !MISSED[track.id]?.includes(date)) byYear[date.slice(0, 4)]![`${track.id}|${date}`] = { done: true, hlc };
  return { tracks: { schemaVersion: 6, records: Object.fromEntries(list.map((x) => [x.track.id, { ...x.track, hlc }])) }, settings: { schemaVersion: 1, records: { textSize: { value: size, hlc } } }, 'progress-2026': { schemaVersion: 1, records: byYear['2026'] }, 'progress-2027': { schemaVersion: 1, records: byYear['2027'] } };
}
async function open(page: Page, list: Item[], language = 'עברית', code = 'he', size = 'normal', dark = false) {
  if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00Z`));
  await page.addInitScript(() => localStorage.setItem('azk.tourSeen', '1'));
  await connectFakeDrive(page, docs(list, size));
  await page.goto('/');
  await expect(page.locator('.session').first()).toBeVisible();
  const later = page.getByRole('button', { name: /Not now|לא עכשיו/ });
  if (await later.isVisible()) await later.click();
  await page.locator('.topbar .icon-btn').click();
  await page.getByRole('button', { name: language, exact: true }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', code);
  await page.locator('.tabs .tab').nth(0).click();
  await expect(page.locator('.month')).toBeVisible();
}
/** The whole screen in one picture, and what is cut or too wide in the month. */
async function shot(page: Page, name: string, width = 390) {
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const report = await page.evaluate(() => ({
    height: Math.ceil(Math.max(...[...document.querySelectorAll('.main > *')].map((e) => e.getBoundingClientRect().bottom)) + window.scrollY) + 100,
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cut: [...document.querySelectorAll<HTMLElement>('.month .cell, .month .cell .day-ref, .month .cell .day-ref span, .track-filter, .month-legend')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => `${e.className} ${e.textContent}`.slice(0, 60)).slice(0, 6),
    over: [...document.querySelectorAll<HTMLElement>('.month .cell')].filter((c) => { const b = c.getBoundingClientRect(); return [...c.querySelectorAll('.day-ref span')].some((s) => { const r = s.getBoundingClientRect(); return r.left < b.left - 0.5 || r.right > b.right + 0.5; }); }).map((c) => c.querySelector('.day-ref')?.textContent).slice(0, 8),
    rows: Math.round((document.querySelector<HTMLElement>('.track-filter')?.offsetHeight ?? 0) / 44),
  }));
  await page.setViewportSize({ width, height: Math.max(700, report.height) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(350);
  console.log('CASE', name, JSON.stringify(report));
  await page.screenshot({ path: `shots/u-${name}.png` });
  await page.setViewportSize({ width, height: 900 });
}
const pick = (page: Page, title: string) => page.locator('.track-filter button').filter({ hasText: title }).first().click();
const progress = async (page: Page) => { await page.locator('.tabs .tab').nth(1).click(); await page.locator('.screen-switch button').nth(1).click(); await expect(page.locator('.track-row').first()).toBeVisible(); };
const month = (page: Page) => page.locator('.main .segmented.wide button').nth(1).click();
const G = ALL.find((x) => x.track.id === 'g')!.track.title;

test.describe('pictures', () => {
  test.use({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
  for (const [mode, language, code, dark] of [['he', 'עברית', 'he', false], ['dark', 'עברית', 'he', true], ['en', 'English', 'en', false], ['fr', 'Français', 'fr', false]] as const) test(`built ${mode}`, async ({ page }) => {
    await open(page, FOUR, language, code, 'normal', dark);
    await shot(page, `b-${mode}-cal-all`);
    await pick(page, G);
    await shot(page, `b-${mode}-cal-one`);
    await progress(page);
    await shot(page, `b-${mode}-prog-tracks`);
    await month(page);
    await shot(page, `b-${mode}-prog-all`);
    await pick(page, G);
    await page.locator('.month .cell[data-date="2027-01-20"]').click();
    await shot(page, `b-${mode}-prog-one`);
  });
  test('built many', async ({ page }) => {
    await open(page, ALL);
    await shot(page, 'b-many-all');
    await page.locator('.track-filter button').last().click();
    for (const { track } of ALL) { await pick(page, track.title); await shot(page, `b-many-${track.id}`); }
  });
});
for (const [language, code] of [['עברית', 'he'], ['English', 'en'], ['Français', 'fr']] as const) test(`built narrow ${code}`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, ALL, language, code, 'larger');
  await shot(page, `n-${code}-all`, 320);
  await page.locator('.track-filter button').last().click();
  for (const { track } of ALL) { await pick(page, track.title); await shot(page, `n-${code}-${track.id}`, 320); }
  await progress(page); await month(page);
  await shot(page, `n-${code}-prog`, 320);
});

test('widths', async ({ page }) => {
  await open(page, ALL);
  await pick(page, G);
  const parts = JSON.parse(readFileSync('e2e/parts.json', 'utf8')) as string[];
  const out = await page.evaluate((all) => {
    const s = document.createElement('span'); s.style.cssText = 'position:absolute;white-space:nowrap;font-size:100px;font-weight:600;font-family:' + getComputedStyle(document.querySelector('.day-ref')!).fontFamily; document.body.append(s);
    return all.map((p) => { s.textContent = p; const est = p.length * 0.62 - (p.match(/[:.,וין׳״'"]/g)?.length ?? 0) * 0.3 + (p.match(/[שמםט]/g)?.length ?? 0) * 0.15; return [p, +(s.getBoundingClientRect().width / 100 / est).toFixed(3), +est.toFixed(2)] as const; }).sort((a, b) => b[1] - a[1]);
  }, parts);
  console.log('CASE widths', out.length, out.filter((x) => x[1] > 1).length, JSON.stringify(out.slice(0, 14)));
});
