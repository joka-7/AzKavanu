import { expect, test, type Browser, type Page } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { SharedDrive, person, type PersonOptions } from './shared-drive';

test.skip(({ isMobile }) => !isMobile, 'phone only');
test.describe.configure({ mode: 'parallel' });
test.setTimeout(60_000);
test.use({ actionTimeout: 10_000 });
mkdirSync('shots', { recursive: true });
const ME = 'david@example.com';
const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
const say = (text: string) => { console.log(text); appendFileSync('shots/log.txt', `${text}\n`); };
const W = {
  he: { tag: 'he-IL', a: 'גמרא בבא מציעא', b: 'משנה יומית', m: 'ערב לימוד', me: 'דוד' },
  en: { tag: 'en-GB', a: 'Gemara, Bava Metzia', b: 'Mishna Yomi', m: 'Study evening', me: 'David' },
  fr: { tag: 'fr-FR', a: 'Guemara, Baba Metsia', b: 'Michna Yomit', m: 'Soirée d’étude', me: 'David' },
} as const;
type Lang = keyof typeof W;
const REMINDER = { id: 'at-start', time: '20:00', onlyIfNotDone: true };
const rule = (id: string, time: string, days?: number[]) => ({ id, time, onlyIfNotDone: true, ...(days ? { days } : {}) });

function seed(drive: SharedDrive, L: Lang, extra: object = {}): void {
  const base = { archived: false, deleted: false };
  drive.seed(ME, 'tracks', { schemaVersion: 6, records: {
    bm: { ...base, id: 'bm', title: W[L].a, color: '#3f4eb5', link: { provider: 'builtin' }, hlc: hlc(1), sessionMinutes: 45,
      schedule: { kind: 'sequential', startDate: '2026-12-18', curriculum: 'talmud', startUnit: 1518, unitsPerSession: 1, unitLabel: '', advance: 'completion', recurrence: { type: 'weekly', daysOfWeek: [0, 1, 2, 3, 4, 5] } },
      time: { start: '20:00' }, reminders: [REMINDER] },
    mishna: { ...base, id: 'mishna', title: W[L].b, color: '#2e7d5b', link: { provider: 'builtin' }, hlc: hlc(2), schedule: { kind: 'fixedCycle', cycle: 'mishnaYomi' }, reminders: [] },
    ...extra,
  } });
  const records: Record<string, unknown> = {};
  for (const d of [18, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30, 31]) records[`bm|2026-12-${d}`] = { done: true, hlc: hlc(d) };
  drive.seed(ME, 'progress-2026', { schemaVersion: 1, records });
}
const saved = (drive: SharedDrive, name: string) => [...drive.files.values()].find((f) => f.name === `${name}.json`)!.content as { records: Record<string, any> };
const open = async (browser: Browser, L: Lang, o: PersonOptions = {}, extra: object = {}): Promise<{ page: Page; drive: SharedDrive }> => {
  const drive = new SharedDrive();
  seed(drive, L, extra);
  const page = await person(browser, drive, ME, { lang: W[L].tag, ...o });
  page.on('pageerror', (e) => say(`PAGE ERROR ${e.message}`));
  await page.addInitScript(() => {
    const w = window as unknown as { __asked: number };
    w.__asked = 0;
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    Notification.requestPermission = async () => { w.__asked++; return 'granted'; };
  });
  await page.goto('/');
  await expect(page.locator('.session').first()).toBeVisible({ timeout: 20_000 });
  return { page, drive };
};
const whole = async (page: Page, name: string) => {
  const wide = await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    const scrolls = (el: Element | null): boolean => !!el && el !== document.body && (/(auto|scroll|hidden)/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
    return [...document.querySelectorAll('body *')].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && !el.closest('.visually-hidden, .skip-link, svg') && (((b.right > innerWidth + 1 || b.left < -1) && !scrolls(el.parentElement)) || (el.matches('button, a.btn') && el.scrollWidth > el.clientWidth + 1)); }).map((el) => `${el.tagName}.${el.className} "${el.textContent?.slice(0, 30)}"`).slice(0, 3);
  });
  say(`${name}: ${wide.length ? `TOO WIDE ${wide.join(' ; ')}` : 'fits'}`);
  const before = page.viewportSize()!;
  const h = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const body = document.querySelector('.sheet-body');
    return body ? Math.ceil((body.scrollHeight + 80) / 0.9) + 10 : document.documentElement.scrollHeight;
  });
  await page.setViewportSize({ width: before.width, height: Math.max(before.height, h) });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `shots/${name}.png` });
  await page.setViewportSize(before);
};
const tab = (page: Page, n: number) => page.locator('.tabs .tab').nth(n).click();
const tracks = async (page: Page) => { await tab(page, 1); await expect(page.locator('.track-list li').first()).toBeVisible(); };
const meeting = async (page: Page, L: Lang) => {
  await page.locator('[data-intro=together]').click();
  await page.locator('.screen-switch button').first().click();
  await page.locator('.list-head .btn.primary').click();
  await page.locator('form input[required][maxlength="80"]').fill(W[L].m);
  await page.locator('form input[required][maxlength="60"]').fill(W[L].me);
  await page.locator('form input[type=date]').first().fill('2027-01-12');
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('section.group')).toBeVisible();
  await page.waitForTimeout(500);
  if (await page.locator('.sheet').count()) await page.locator('.sheet-head button').click();
};

const LOOKS: [string, Lang, PersonOptions][] = [
  ['he-light', 'he', {}], ['he-dark', 'he', { dark: true }],
  ['en-light', 'en', {}], ['en-dark', 'en', { dark: true }],
  ['fr-light', 'fr', {}], ['fr-dark', 'fr', { dark: true }],
  ['he-narrow', 'he', { width: 320, height: 640, large: true }], ['fr-narrow', 'fr', { width: 320, height: 640, large: true }], ['en-narrow', 'en', { width: 320, height: 640, large: true }],
];
for (const [look, L, o] of LOOKS) {
  test(`screens ${look}`, async ({ browser }) => {
    const { page } = await open(browser, L, o);
    await page.locator('.session .more-btn').first().click();
    await expect(page.locator('.install-note')).toBeVisible();
    await whole(page, `${look}-1-calendar`);
    await page.locator('.install-note .btn.primary').click();
    await expect(page.locator('.track-list li')).toHaveCount(2);
    await whole(page, `${look}-2-tracks`);
    await page.locator('.track-list .session-link').first().click();
    await expect(page.locator('.event-panel')).toBeVisible();
    await whole(page, `${look}-3-add`);
    await page.locator('.sheet-head button').click();
    await page.locator('.track-list .more-btn').first().click();
    await page.evaluate(() => { document.querySelector<HTMLDetailsElement>('details.form-more')!.open = true; });
    await whole(page, `${look}-4-form`);
    await page.goBack();
    await meeting(page, L);
    await whole(page, `${look}-5-meeting`);
    await page.locator('.topbar .icon-btn').click();
    await expect(page.locator('.settings')).toBeVisible();
    await page.waitForTimeout(300);
    await whole(page, `${look}-6-settings`);
    await tab(page, 0);
    await expect(page.locator('.session').first()).toBeVisible();
    say(`${look}: notice after it was answered: ${await page.locator('.install-note').count()}; notification questions: ${await page.evaluate(() => (window as any).__asked)}`);
  });
}

test('every saved hour, and what stays saved', async ({ browser }) => {
  const reminders = [rule('r1', '07:00'), rule('r2', '20:00'), rule('r3', '14:00', [5])];
  const tehillim = { id: 'teh', title: 'תהילים', color: '#c05621', archived: false, deleted: false, hlc: hlc(3), link: { provider: 'none' }, schedule: { kind: 'freeform', startDate: '2026-12-01', recurrence: { type: 'daily' } }, reminders };
  const { page, drive } = await open(browser, 'he', {}, { teh: tehillim });
  // The meeting's own reminder, as an Android device would have saved it.
  await tracks(page);
  const card = page.locator('.track-list li', { hasText: 'תהילים' });
  say(`HOURS on the card: ${await card.locator('.session-link').innerText()}`);
  await card.locator('.session-link').click();
  const links = await page.locator('.google-calendar a').evaluateAll((l) => l.map((a) => `${a.textContent} -> ${new URL((a as HTMLAnchorElement).href).searchParams.get('dates')} ${new URL((a as HTMLAnchorElement).href).searchParams.get('recur')}`));
  for (const x of links) say(`HOURS ${x}`);
  expect(links).toHaveLength(3);
  await whole(page, 'hours-add');
  await page.locator('.sheet-head button').click();
  // Editing in the browser: the name only.
  await card.locator('.more-btn').click();
  await page.locator('form.card input[maxlength="120"]').first().fill('תהילים יומי');
  await page.locator('form.card button[type=submit]').click();
  await expect(page.locator('.track-list li', { hasText: 'תהילים יומי' })).toBeVisible();
  await expect.poll(() => saved(drive, 'tracks').records.teh.title, { timeout: 20_000 }).toBe('תהילים יומי');
  expect(saved(drive, 'tracks').records.teh.reminders).toEqual(reminders);
  expect(saved(drive, 'tracks').records.bm.reminders).toEqual([REMINDER]);
  say('SAVED reminders in Drive are the same after an edit in the browser');
});

test('a new track at a fixed time opens the calendar after saving', async ({ browser }) => {
  const { page, drive } = await open(browser, 'he');
  await tracks(page);
  await page.locator('[data-intro=new-track]').click();
  await page.locator('.category').last().click();
  await page.locator('form.card input[maxlength="120"]').first().fill('גיטרה');
  await page.locator('form.card select').filter({ has: page.locator('option[value=fixed]') }).selectOption('fixed');
  await expect(page.getByRole('checkbox', { name: 'להוסיף ליומן אחרי השמירה' })).toBeChecked();
  await whole(page, 'new-form');
  await page.locator('form.card button[type=submit]').click();
  await expect(page.locator('.event-panel')).toBeVisible();
  await whole(page, 'new-saved');
  await expect.poll(() => Object.values(saved(drive, 'tracks').records).some((t) => t.title === 'גיטרה'), { timeout: 20_000 }).toBe(true);
  say(`NEW TRACK reminders: ${JSON.stringify(Object.values(saved(drive, 'tracks').records).find((t) => t.title === 'גיטרה').reminders)}`);
});
