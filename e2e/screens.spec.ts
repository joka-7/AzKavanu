import { expect, test, type Locator, type Page } from '@playwright/test';
import { connectFakeDrive } from './fake-drive';

// Every screen, in every language, on the narrowest phone at the largest text size. Nothing may need sideways scrolling.
test.use({ viewport: { width: 320, height: 640 } });
test.skip(({ isMobile }) => !isMobile, 'a phone-size check');

const iso = (daysAgo: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;

/** Three tracks, one of them seven days into Bava Metzia at a daf a day, and the largest text size. */
function savedStudy() {
  const track = (id: string, title: string, n: number, schedule: object, more: object = {}) => ({ id, title, color: '#27408b', schedule, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: hlc(n), ...more });
  const daily = { recurrence: { type: 'daily' }, unitLabel: '', advance: 'completion' };
  const bavaMetzia = track('own', 'בבא מציעא', 1, { kind: 'sequential', startDate: iso(7), curriculum: 'talmud', startUnit: 1518, unitsPerSession: 1, ...daily });
  const cycle = track('cycle', 'Daf Yomi', 2, { kind: 'fixedCycle', cycle: 'dafYomi' }, { time: { start: '20:00' }, reminders: [{ id: 'at-start', time: '20:00', onlyIfNotDone: true }, { id: 'r_1', time: '07:00', onlyIfNotDone: true }], sessionMinutes: 45, notes: 'With the morning group' });
  const lessons = track('lessons', 'Apprentissage hebdomadaire', 3, { kind: 'sequential', startDate: iso(20), curriculum: 'custom', startUnit: 1, totalUnits: 40, unitsPerSession: 1, unitLabel: 'Leçon', recurrence: { type: 'weekly', daysOfWeek: [0, 1, 2, 3, 4] }, advance: 'calendar' }, { goal: { date: iso(-60), kind: 'exam' }, link: { provider: 'none' } });
  // A review day whatever today is: the order began 29 days ago, so its fifth week is on now.
  const reviews = track('reviews', 'גמרא עם חזרות', 4, { kind: 'talmudReviews', startDate: iso(29), order: { date: iso(29), tractate: 'Avodah Zarah' } });
  const byYear: Record<string, Record<string, object>> = {};
  for (let day = 1; day <= 7; day++) (byYear[iso(day).slice(0, 4)] ??= {})[`own|${iso(day)}`] = { done: true, hlc: hlc(day) };
  return {
    tracks: { schemaVersion: 6, records: { own: bavaMetzia, cycle, lessons, reviews } },
    settings: { schemaVersion: 1, records: { textSize: { value: 'larger', hlc: hlc(1) }, displayName: { value: 'Jean-Christophe', hlc: hlc(1) } } },
    ...Object.fromEntries(Object.entries(byYear).map(([year, records]) => [`progress-${year}`, { schemaVersion: 1, records }])),
  };
}

/** What reaches past the edge of the screen, outside anything that scrolls by itself, and buttons and days of the month whose words are cut. */
const overflowing = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const named = (el: Element) => `${el.tagName.toLowerCase()}.${el.className.replace(/ /g, '.')} "${(el.textContent ?? '').trim().slice(0, 40)}"`;
    const scrolls = (el: Element | null): boolean => !!el && el !== document.body && (/(auto|scroll|hidden)/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
    const found = [...document.querySelectorAll('body *')].filter((el) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || el.closest('.visually-hidden, .skip-link, svg')) return false;
      if ((box.right > width + 1 || box.left < -1) && !scrolls(el.parentElement)) return true;
      return (el.tagName === 'BUTTON' || el.matches('.day-ref > span')) && el.scrollWidth > el.clientWidth + 1;
    });
    // Only the innermost: what is around it is wide because of it.
    const inner = found.filter((el) => !found.some((other) => other !== el && el.contains(other)));
    if (inner.length === 0 && document.documentElement.scrollWidth > width) inner.push(document.documentElement);
    return inner.map(named).slice(0, 6);
  });

const LANGUAGES = [
  ['English', 'en'],
  ['עברית', 'he'],
  ['Français', 'fr'],
] as const;

for (const [language, code] of LANGUAGES) {
  test(`no screen is wider than a narrow phone at the largest text size (${language})`, async ({ page }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    const look = async (screen: string) => {
      await page.waitForTimeout(150);
      problems.push(...(await overflowing(page)).map((what) => `${screen}: ${what}`));
    };
    // Pressed from the page itself: on a screen that is too wide a tap can miss, and the rest should still be looked at.
    const press = (button: Locator) => button.evaluate((el: HTMLElement) => el.click());
    const tab = (n: number) => press(page.locator('.tabs .tab').nth(n));
    const primary = () => page.locator('.list-head .btn.primary').first();
    /** The screens of one section, by their place in the switch at its top. */
    const section = (n: number) => press(page.locator('.screen-switch button').nth(n));

    await page.addInitScript(() => localStorage.setItem('azk.tourSeen', '1'));
    await connectFakeDrive(page, savedStudy());
    await page.goto('/');
    await expect(page.locator('.session').first()).toBeVisible();
    await press(page.locator('.topbar .icon-btn'));
    await press(page.getByRole('button', { name: language }));
    await expect(page.locator('html')).toHaveAttribute('lang', code);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.fontSize)).toBe('150%');
    await look('settings');

    await tab(0);
    await look('day');
    for (const more of await page.locator('.session .more-btn').all()) await press(more);
    await look('day, a session open');
    /** The month with each track chosen in turn. */
    const eachTrack = async (screen: string) => {
      const buttons = page.locator('.track-filter button');
      for (let i = await buttons.count(); i > 0; i--) {
        await press(buttons.nth(i - 1));
        await look(`${screen}, button ${i}`);
      }
    };
    await eachTrack('month');

    await tab(1);
    await expect(page.locator('.track-list li').first()).toBeVisible();
    await look('tracks');
    await press(page.locator('.track-list .session-link', { hasText: '20:00' }));
    await look('add to calendar');
    await press(page.locator('.sheet-head .btn'));
    await press(page.locator('.track-list li', { hasText: 'בבא מציעא' }).locator('.more-btn'));
    await press(page.locator('.form-more summary'));
    await look('edit a tractate');
    await press(page.locator('form .actions').last().locator('.btn').nth(1));
    await press(page.locator('.track-list li', { hasText: 'hebdomadaire' }).locator('.more-btn'));
    await look('edit lessons');
    await press(page.locator('form .actions').last().locator('.btn').nth(1));
    await press(page.locator('.track-list li', { hasText: 'גמרא עם חזרות' }).locator('.more-btn'));
    await look('edit reviews of my own');
    await press(page.locator('.choice-row').first());
    await look('edit reviews with everyone');
    await press(page.locator('form .actions').last().locator('.btn').nth(1));
    await press(primary());
    await look('choose what to study');
    const categories = await page.locator('.category').count();
    for (let i = 0; i < categories - 1; i++) {
      await press(page.locator('.category').nth(i));
      await look(`category ${i + 1}`);
      await press(page.locator('.list-head .btn').first());
    }
    // The last one, for anything else, goes straight to the form.
    await press(page.locator('.category').last());
    await look('new track');
    await press(page.locator('form .actions').last().locator('.btn').nth(1));
    await section(1);
    await look('progress');
    await press(page.locator('.main .segmented.wide button').nth(1));
    await look('progress by month');
    await eachTrack('progress by month');
    await press(page.locator('.month .cell').nth(8));
    await look('progress by month, a day');
    await press(page.locator('.main .segmented.wide button').first());
    await press(page.locator('.track-row').first());
    await look('progress of a track');

    await tab(2);
    await expect(primary()).toBeVisible();
    await look('meetings');
    await press(primary());
    await look('new meeting');
    await page.locator('form input:not([type])').first().fill('Rencontre du séminaire');
    await page.locator('form input[type=date]').first().fill(iso(-3));
    await press(page.locator('form button[type=submit]'));
    await expect(page.locator('.group')).toBeVisible();
    await look('a meeting');
    await section(1);
    await press(primary());
    await look('new study group');
    await page.locator('input[name=group-kind]').nth(1).check();
    await look('new group that finishes together');
    await page.locator('form input:not([type])').first().fill('Bibliothèque');
    await press(page.locator('form button[type=submit]'));
    await expect(page.locator('.siyum')).toBeVisible();
    await look('a group that finishes together');
    await press(page.locator('.siyum-head').first());
    await press(page.locator('.siyum-part').first());
    await look('taking a part');
    await press(page.locator('.siyum-body form button.primary'));
    await expect(page.locator('.siyum .access-list').first()).toBeVisible();
    await look('a part taken');

    expect(problems).toEqual([]);
  });
}

test('a new pace goes on from the daf the track is up to', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('azk.tourSeen', '1'));
  await connectFakeDrive(page, savedStudy());
  await page.goto('/');
  await expect(page.locator('.session').first()).toBeVisible();
  await page.locator('.tabs .tab').nth(1).click();
  const row = page.locator('.track-list li', { hasText: 'בבא מציעא' });
  const before = await row.locator('.unit').textContent();
  await row.locator('.more-btn').click();
  await page.getByRole('spinbutton', { name: 'Amount per session' }).fill('2');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(row.locator('.unit')).toHaveText(new RegExp(`^${before}–`));
});
