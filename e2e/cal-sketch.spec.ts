import { expect, test, type Page } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { SharedDrive, person } from './shared-drive';

/** Pictures of an idea: the "after" ones change only the page in front of the camera, nothing is built. */
test.skip(({ isMobile }) => !isMobile, 'phone only');
test.describe.configure({ mode: 'parallel' });
test.setTimeout(60_000);
test.use({ actionTimeout: 10_000 });
mkdirSync('shots', { recursive: true });
const ME = 'david@example.com';
const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
const say = (text: string) => { console.log(text); appendFileSync('shots/log.txt', `${text}\n`); };

function seed(drive: SharedDrive): void {
  const base = { archived: false, deleted: false };
  drive.seed(ME, 'tracks', { schemaVersion: 6, records: {
    bm: { ...base, id: 'bm', title: 'גמרא בבא מציעא', color: '#3f4eb5', link: { provider: 'builtin' }, hlc: hlc(1), sessionMinutes: 45,
      schedule: { kind: 'sequential', startDate: '2026-12-18', curriculum: 'talmud', startUnit: 1518, unitsPerSession: 1, unitLabel: '', advance: 'completion', recurrence: { type: 'weekly', daysOfWeek: [0, 1, 2, 3, 4, 5] } },
      time: { start: '20:00', dayStarts: { 5: '14:00' } },
      reminders: [{ id: 'at-start', time: '20:00', onlyIfNotDone: true, days: [0, 1, 2, 3, 4] }, { id: 'at-start:14:00', time: '14:00', onlyIfNotDone: true, days: [5] }] },
    mishna: { ...base, id: 'mishna', title: 'משנה יומית', color: '#2e7d5b', link: { provider: 'builtin' }, hlc: hlc(2), schedule: { kind: 'fixedCycle', cycle: 'mishnaYomi' }, reminders: [] },
  } });
  const records: Record<string, unknown> = {};
  for (const d of [18, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30, 31]) records[`bm|2026-12-${d}`] = { done: true, hlc: hlc(d) };
  drive.seed(ME, 'progress-2026', { schemaVersion: 1, records });
}
const open = async (browser: Parameters<typeof person>[0]): Promise<Page> => {
  const drive = new SharedDrive();
  seed(drive);
  const page = await person(browser, drive, ME);
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Notification.requestPermission = async () => 'granted';
  });
  await page.goto('/');
  await expect(page.locator('.session').first()).toBeVisible({ timeout: 20_000 });
  return page;
};
/** The whole screen, however long, at the phone's width. */
const whole = async (page: Page, name: string) => {
  const wide = await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    return [...document.querySelectorAll('main *, .sheet *')].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && !el.closest('.visually-hidden, svg') && (b.right > innerWidth + 1 || b.left < -1); }).map((el) => `${el.tagName}.${el.className}`).slice(0, 3);
  });
  say(`${name}: ${wide.length ? `TOO WIDE ${wide.join(' ; ')}` : 'fits'}`);
  const before = page.viewportSize()!;
  const h = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const body = document.querySelector('.sheet-body');
    return body ? body.scrollHeight + 190 : document.documentElement.scrollHeight;
  });
  await page.setViewportSize({ width: before.width, height: Math.max(before.height, h) });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `shots/${name}.png` });
  await page.setViewportSize(before);
};
/** Small helpers put in the page for the "after" pictures. */
const helpers = (page: Page) => page.evaluate(() => {
  const w = window as unknown as Record<string, unknown>;
  const icon = '<svg class="btn-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>';
  w.icon = icon;
  w.big = (text: string) => { const a = document.createElement('a'); a.className = 'btn primary'; a.style.cssText = 'width:100%;min-height:48px;justify-content:center;flex-basis:100%'; a.innerHTML = `${icon}${text}`; return a; };
});
type W = { icon: string; big: (t: string) => HTMLElement };

const tracksTab = async (page: Page) => { await page.locator('.tabs .tab').nth(1).click(); await expect(page.locator('.track-list li')).toHaveCount(2); };

test('calendar screen', async ({ browser }) => {
  const page = await open(browser);
  await page.locator('.session .more-btn').first().click();
  await expect(page.locator('.session-more')).toBeVisible();
  await whole(page, 'luach-today');
  await helpers(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    const button = [...document.querySelectorAll('.session-more .btn')].at(-1)!;
    button.innerHTML = `${w.icon}הוספה ליומן`;
    const note = document.createElement('aside');
    note.className = 'done-note install-note';
    note.innerHTML = '<p><strong>התזכורות עוברות ליומן</strong> <span class="small">בדפדפן הן הופיעו רק כשהאפליקציה פתוחה. היומן מזכיר תמיד. השעות ששמרת נשארו, וצריך להוסיף אותן ליומן פעם אחת.</span></p><div class="actions tight"><button class="btn primary">למסלולים עם תזכורת</button><button class="btn">הבנתי</button></div>';
    document.querySelector('main')!.prepend(note);
  });
  await whole(page, 'luach-after');
});

test('tracks', async ({ browser }) => {
  const page = await open(browser);
  await tracksTab(page);
  await whole(page, 'tracks-today');
  await helpers(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    for (const li of document.querySelectorAll('.track-list li')) {
      const chip = [...li.querySelectorAll('.chip')].find((c) => c.textContent?.startsWith('תזכורת '));
      const link = li.querySelector('.session-link')!;
      link.innerHTML = `${w.icon}הוספה ליומן${chip ? ' · 20:00, 14:00' : ''}`;
      chip?.remove();
    }
  });
  await whole(page, 'tracks-after');
});

test('adding to the calendar', async ({ browser }) => {
  const page = await open(browser);
  await tracksTab(page);
  await page.locator('.track-list .session-link').first().click();
  await expect(page.locator('.sheet .choice-row')).toHaveCount(2);
  await whole(page, 'add-today-1');
  await page.locator('.sheet .choice-row').nth(1).click();
  await expect(page.locator('.event-panel')).toBeVisible();
  say(`GOOGLE LINKS: ${(await page.locator('.event-panel a.btn').evaluateAll((l) => l.map((a) => decodeURIComponent((a as HTMLAnchorElement).href)))).join(' || ')}`);
  await whole(page, 'add-today-2');
  await helpers(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    const panel = document.querySelector('.event-panel')!;
    const actions = panel.querySelector('.actions.tight')!;
    const picker = [...panel.children].find((c) => c.matches('.field[role=group]') && c.querySelector('.lead-picker'))!;
    const note = [...panel.children].find((c) => c.matches('p.muted') && c.textContent?.includes('Google Calendar'))!;
    const google = document.createElement('div');
    google.className = 'actions tight';
    for (const a of actions.querySelectorAll('a.btn')) { google.append(w.big(`פתיחה ביומן גוגל · ${a.textContent!.split('·').at(-1)!.trim()}`)); a.remove(); }
    picker.before(google);
    note.textContent = 'היומן מזכיר גם כשהאפליקציה סגורה. ביומן גוגל ההתראה קופצת לפי ההגדרות שלכם שם, ואפשר לשנות אותה באירוע.';
    google.after(note);
    picker.querySelector('span')!.textContent = 'התראה בקובץ ליומן אחר';
    const file = actions.querySelector('.btn.primary')!;
    file.className = 'btn';
    file.textContent = 'קובץ ליומן אחר';
  });
  await whole(page, 'add-after');
});

test('track form', async ({ browser }) => {
  const page = await open(browser);
  await tracksTab(page);
  await page.locator('.track-list .more-btn').first().click();
  await expect(page.locator('form.card')).toBeVisible();
  await page.evaluate(() => { document.querySelector<HTMLDetailsElement>('details.form-more')!.open = true; });
  await whole(page, 'form-today');
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('label.choice')].find((l) => l.textContent?.includes('להזכיר לי ללמוד'))!;
    let next = row.nextElementSibling;
    while (next && !next.matches('fieldset')) { const after = next.nextElementSibling; next.remove(); next = after; }
    const box = row.querySelector('input')!;
    row.innerHTML = '';
    row.append(box, ' להוסיף ליומן אחרי השמירה');
    [...document.querySelectorAll('.form-more fieldset')].find((f) => f.querySelector('legend')?.textContent === 'תזכורות')!.remove();
    document.querySelector('.form-more summary small')!.textContent = 'משך הלימוד, קישורים והערות';
  });
  await whole(page, 'form-after');
});

test('meeting', async ({ browser }) => {
  const page = await open(browser);
  await page.locator('[data-intro=together]').click();
  await page.locator('.screen-switch button').first().click();
  await page.locator('.list-head .btn.primary').click();
  await page.locator('form input[required][maxlength="80"]').fill('ערב לימוד');
  await page.locator('form input[required][maxlength="60"]').fill('דוד');
  await page.locator('form input[type=date]').first().fill('2027-01-12');
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('section.group')).toBeVisible();
  // The invitation opens by itself after a meeting is made.
  await page.waitForTimeout(500);
  if (await page.locator('.sheet').count()) await page.locator('.sheet-head button').click();
  await page.locator('section.group .lead-picker select').first().selectOption('before');
  await page.waitForTimeout(500);
  await whole(page, 'meeting-today');
  await helpers(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    const card = document.querySelector('section.group')!;
    const actions = card.querySelector('.meeting-actions')!;
    const google = w.big('פתיחה ביומן גוגל');
    actions.querySelector('a[href*="calendar.google"]')!.remove();
    const file = actions.querySelector('.btn.primary')!;
    file.className = 'btn';
    file.innerHTML = 'קובץ ליומן אחר';
    actions.prepend(google);
    card.querySelector('.lead-picker')!.closest('.field')!.parentElement!.remove();
    [...card.querySelectorAll('p.muted')].find((p) => p.textContent?.includes('בקובץ היומן'))!.textContent = 'היומן מזכיר גם כשהאפליקציה סגורה. ביומן גוגל ההתראה לפי ההגדרות שלכם שם, ובקובץ 30 דקות לפני. אם הפגישה זזה, מוסיפים אותה שוב.';
  });
  await whole(page, 'meeting-after');
});

test('settings', async ({ browser }) => {
  const page = await open(browser);
  await page.locator('.topbar .icon-btn').click();
  await expect(page.locator('.settings')).toBeVisible();
  await page.waitForTimeout(400);
  await whole(page, 'settings-today');
  await page.evaluate(() => {
    const head = [...document.querySelectorAll('.settings-group')].find((h) => h.textContent === 'תזכורות במכשיר זה')!;
    head.textContent = 'תזכורות';
    head.nextElementSibling!.innerHTML = '<div class="settings-block"><p>בדפדפן היומן מזכיר, גם כשהאפליקציה סגורה. במסלול או בפגישה לוחצים על ״הוספה ליומן״.</p></div>';
  });
  await whole(page, 'settings-after');
});
