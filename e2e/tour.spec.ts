import { expect, test, type Locator } from '@playwright/test';

test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1.5, timezoneId: 'Asia/Jerusalem' });
test.skip(({ isMobile }) => !isMobile, 'phone pictures');

export const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
const TITLES = { en: ['Daf Yomi', 'Parashat HaShavua'], he: ['דף יומי', 'פרשת השבוע'], fr: ['Daf Yomi', 'Paracha de la semaine'] } as const;
const NAMES = { en: 'English', he: 'עברית', fr: 'Français' } as const;

export function saved(code: keyof typeof TITLES, both: boolean) {
  const track = (id: string, title: string, n: number, color: string, schedule: object) => ({ id, title, color, schedule, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: hlc(n) });
  const records: Record<string, object> = {};
  for (let day = 16; day <= 28; day++) if (day !== 23) records[`daf|2026-12-${day}`] = { done: true, hlc: hlc(day) };
  records['daf|2026-12-29'] = { done: true, doneAt: '2026-12-29T19:30:00.000Z', hlc: hlc(29) };
  if (both) for (let day = 24; day <= 29; day++) records[`week|2026-12-${day}`] = { done: true, hlc: hlc(5) };
  return {
    tracks: { schemaVersion: 2, records: {
      daf: track('daf', TITLES[code][0], 1, '#3f4eb5', { kind: 'fixedCycle', cycle: 'dafYomi' }),
      ...(both ? { week: track('week', TITLES[code][1], 2, '#c05621', { kind: 'fixedCycle', cycle: 'parasha' }) } : {}),
    } },
    'progress-2026': { schemaVersion: 1, records },
  };
}

for (const code of ['en', 'he', 'fr'] as const) {
  test(`tour ${code}`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('dialog').waitFor();
    if (code !== 'en') {
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
      await page.locator('.topbar .icon-btn').click();
      await page.getByRole('button', { name: NAMES[code] }).click();
      await page.reload();
      await page.evaluate(() => localStorage.removeItem('azk.tourSeen'));
      await page.reload();
    }
    await expect(page.locator('dialog img, .tour img').first()).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `shots/${code}/dialog.png` });
  });
}
