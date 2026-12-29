import { expect, test, type Locator } from '@playwright/test';

test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1.5, timezoneId: 'Asia/Jerusalem' });
test.skip(({ isMobile }) => !isMobile, 'phone pictures');

const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
const TITLES = { en: ['Daf Yomi', 'Parashat HaShavua'], he: ['דף יומי', 'פרשת השבוע'], fr: ['Daf Yomi', 'Paracha de la semaine'] } as const;
const NAMES = { en: 'English', he: 'עברית', fr: 'Français' } as const;

function saved(code: keyof typeof TITLES, both: boolean) {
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
    await page.clock.setFixedTime(new Date('2026-12-29T19:30:00Z'));
    await page.addInitScript(() => {
      localStorage.setItem('azk.tourSeen', '1');
      localStorage.setItem('azk.installDismissed', '1');
      localStorage.setItem('azk.backupAskedAt', String(Date.parse('2026-12-29T00:00:00Z')));
    });
    const press = (b: Locator) => b.evaluate((el: HTMLElement) => el.click());
    const load = async (both: boolean) => {
      await press(page.locator('.topbar .icon-btn'));
      await page.locator('input[type=file]:not([aria-label])').setInputFiles({ name: 'k.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved(code, both))) });
      await page.waitForTimeout(500);
    };
    const shot = async (n: number) => {
      await page.evaluate((day) => {
        (document.activeElement as HTMLElement | null)?.blur();
        const list = document.querySelector('.session')!;
        const bar = document.querySelector('.topbar')!.getBoundingClientRect();
        const head = day ? document.querySelector('.card.day')!.getBoundingClientRect().bottom + window.scrollY : 0;
        window.scrollTo(0, day && list ? head - bar.height : 0);
      }, n === 1);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `shots/${code}/${n}.png` });
    };
    await page.goto('/');
    await press(page.locator('.topbar .icon-btn'));
    await press(page.getByRole('button', { name: NAMES[code] }));
    await expect(page.locator('html')).toHaveAttribute('lang', code);
    await load(false);
    await press(page.locator('.tabs .tab').nth(0));
    await expect(page.locator('.session').first()).toBeVisible();
    await shot(1);
    await load(true);
    await press(page.locator('.tabs .tab').nth(1));
    await expect(page.locator('.track-list li')).toHaveCount(2);
    await shot(3);
    await press(page.locator('.list-head .btn.primary').first());
    await press(page.locator('.category').first());
    await shot(2);
    await press(page.locator('.list-head .btn').last());
    await press(page.locator('.screen-switch button').nth(1));
    await expect(page.locator('.track-row')).toHaveCount(2);
    await shot(4);
  });
}
