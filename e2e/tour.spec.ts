import { expect, test } from '@playwright/test';

test.use({ deviceScaleFactor: 2, timezoneId: 'Asia/Jerusalem' });
test.skip(({ isMobile }) => !isMobile, 'phone pictures');

const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
function saved() {
  const track = (id: string, title: string, n: number, color: string, cycle: string) => ({ id, title, color, schedule: { kind: 'fixedCycle', cycle }, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: hlc(n) });
  const records: Record<string, object> = {};
  for (let day = 16; day <= 28; day++) if (day !== 23) records[`daf|2026-12-${day}`] = { done: true, hlc: hlc(day) };
  return {
    tracks: { schemaVersion: 2, records: { daf: track('daf', 'דף יומי', 1, '#3f4eb5', 'dafYomi'), week: track('week', 'פרשת השבוע', 2, '#c05621', 'parasha'), mishna: track('mishna', 'משנה יומית', 3, '#1f7a5a', 'mishnaYomi') } },
    'progress-2026': { schemaVersion: 1, records },
  };
}
const OPEN = { en: 'How the app works', he: 'איך האפליקציה עובדת', fr: 'Comment marche l’application' } as const;
const BIG = { en: 'Larger', he: 'גדול יותר', fr: 'Plus grande' } as const;
type L = keyof typeof OPEN;
const cases: [string, L, number, number, boolean, boolean, boolean][] = [
  ['a-he-new', 'he', 390, 780, false, false, false],
  ['b-he-small-large', 'he', 320, 568, true, false, false],
  ['c-he-tracks', 'he', 390, 780, false, true, false],
  ['d-he-tracks-small-large', 'he', 320, 568, true, true, false],
  ['e-en', 'en', 390, 780, false, false, false],
  ['f-en-small-large', 'en', 320, 568, true, false, false],
  ['g-fr', 'fr', 390, 780, false, false, false],
  ['h-fr-small-large', 'fr', 320, 568, true, true, false],
  ['i-he-dark', 'he', 390, 780, false, true, true],
];
for (const [name, lang, width, height, largest, tracks, dark] of cases) {
  test.describe(name, () => {
    test.use({ locale: lang === 'he' ? 'he-IL' : lang === 'fr' ? 'fr-FR' : 'en-US', colorScheme: dark ? 'dark' : 'light' });
    test(name, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.clock.setFixedTime(new Date('2026-12-30T08:00:00Z'));
      const first = !largest && !tracks;
      await page.addInitScript((seen) => {
        if (seen) localStorage.setItem('azk.tourSeen', '1');
        localStorage.setItem('azk.backupAskedAt', String(Date.parse('2026-12-29T00:00:00Z')));
      }, !first);
      await page.goto('/');
      if (!first) {
        await page.locator('.topbar .icon-btn').click();
        if (largest) await page.getByRole('group').filter({ has: page.locator('button') }).locator('button', { hasText: BIG[lang] }).first().click().catch(() => console.log('NOBIG', name));
        if (tracks) await page.locator('input[type=file]:not([aria-label])').setInputFiles({ name: 'k.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved())) });
        await page.waitForTimeout(500);
        await page.getByRole('button', { name: OPEN[lang] }).click();
      }
      const intro = page.locator('.intro');
      await expect(intro).toBeVisible();
      for (let n = 1; n <= 5; n++) {
        await page.waitForTimeout(600);
        const info = await page.evaluate(() => {
          const r = (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
          return { bar: r('.intro'), frame: r('.intro-frame'), tabs: r('.tabs'), top: r('.topbar'), over: document.documentElement.scrollWidth - innerWidth, y: scrollY, max: document.documentElement.scrollHeight - innerHeight };
        });
        console.log('STEP', name, n, JSON.stringify(info));
        await page.screenshot({ path: `shots/${name}/${n}.png` });
        if (n < 5) await page.locator('.intro-next').click();
      }
      if (name === 'c-he-tracks') {
        await page.locator('.intro-prev').click();
        await page.goBack();
        await expect(intro).toBeHidden();
        console.log('STEP after Back:', await page.locator('main h2').first().textContent(), 'inert', await page.locator('.shell[inert]').count());
      }
    });
  });
}
