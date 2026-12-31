import { expect, test, type Page } from '@playwright/test';
import { connectFakeDrive } from './fake-drive';

test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
test.skip(({ isMobile }) => !isMobile, 'phone pictures');
const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
const saved = (lang: string, size: string) => ({
  tracks: { schemaVersion: 6, records: { r: { id: 'r', title: { he: 'גמרא עם חזרות', en: 'Gemara with reviews', fr: 'Guemara avec révisions' }[lang], color: '#3f4eb5', schedule: { kind: 'talmudReviews', startDate: '2026-12-31', order: { date: '2026-10-11', tractate: 'Sanhedrin' } }, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: hlc(1) } } },
  settings: { schemaVersion: 1, records: { textSize: { value: size, hlc: hlc(1) }, displayName: { value: 'J', hlc: hlc(1) } } },
});
const wide = (page: Page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  return [document.documentElement.scrollWidth - w, ...[...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && !e.closest('.visually-hidden, .skip-link, svg') && (b.right > w + 1 || b.left < -1); }).slice(0, 4).map((e) => `${e.tagName}.${e.className} ${(e.textContent ?? '').slice(0, 30)}`)];
});
async function open(page: Page, lang: string, date: string, size = 'normal') {
  await page.clock.setFixedTime(new Date(`${date}T12:00:00Z`));
  await page.addInitScript(() => localStorage.setItem('azk.tourSeen', '1'));
  await connectFakeDrive(page, saved(lang, size));
  await page.goto('/');
  await expect(page.locator('.session').first()).toBeVisible();
  const later = page.getByRole('button', { name: /Not now|לא עכשיו|Pas maintenant/ });
  if (await later.isVisible()) await later.click();
  await page.locator('.topbar .icon-btn').click();
  await page.getByRole('button', { name: { he: 'עברית', en: 'English', fr: 'Français' }[lang] ?? '', exact: true }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}
const tab = (page: Page, n: number) => page.locator('.tabs .tab').nth(n).click();
const DAYS = { weekday: '2026-12-31', friday: '2027-01-01', review: '2027-01-18', lastdaf: '2027-04-12', after: '2027-04-13', endfriday: '2027-04-16', endshabbat: '2027-04-17', next: '2027-05-02' };

for (const scheme of ['light', 'dark'] as const) for (const lang of ['he', 'en', 'fr'] as const) {
  if (scheme === 'dark' && lang !== 'he') continue;
  for (const [name, date] of Object.entries(DAYS)) {
    if (lang !== 'he' && !['endfriday', 'endshabbat'].includes(name)) continue;
    test(`${scheme} ${lang} ${name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, lang, date);
      await tab(page, 0);
      await expect(page.locator('.session-parts')).toBeVisible();
      await page.waitForTimeout(300);
      console.log('WIDE', scheme, lang, name, JSON.stringify(await wide(page)));
      await page.screenshot({ path: `shots/${scheme}-${lang}-${name}.png` });
    });
  }
  test(`${scheme} ${lang} form`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, lang, '2026-12-31');
    await tab(page, 1);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `shots/${scheme}-${lang}-tracks.png` });
    await page.locator('.list-head .btn.primary').first().click();
    await page.locator('.category').first().click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `shots/${scheme}-${lang}-choose.png` });
    await page.setViewportSize({ width: 390, height: 1420 });
    await page.locator('.preset').nth(1).click();
    await expect(page.locator('.choice-row')).toHaveCount(2);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `shots/${scheme}-${lang}-join.png` });
    await page.locator('.choice-row').nth(1).click();
    await page.locator('form select').nth(1).selectOption('Makkot');
    await page.waitForTimeout(200);
    console.log('WIDE', scheme, lang, 'form', JSON.stringify(await wide(page)));
    await page.screenshot({ path: `shots/${scheme}-${lang}-own.png` });
    if (lang === 'he') {
      await page.locator('form input[type=date]').first().fill('2027-01-06');
      await page.locator('form button[type=submit]').click();
      await expect(page.locator('.track-list li')).toHaveCount(2);
      await page.screenshot({ path: `shots/${scheme}-${lang}-saved.png` });
    }
  });
}
for (const lang of ['he', 'en', 'fr'] as const) test(`narrow largest ${lang}`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, lang, '2027-04-16', 'larger');
  await tab(page, 0);
  await expect(page.locator('.session-parts')).toBeVisible();
  await page.waitForTimeout(300);
  console.log('WIDE narrow', lang, JSON.stringify(await wide(page)));
  await page.screenshot({ path: `shots/narrow-${lang}-endfriday.png`, fullPage: true });
});
