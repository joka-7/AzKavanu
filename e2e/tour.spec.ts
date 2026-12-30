import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
test.skip(({ isMobile }) => !isMobile, 'phone pictures');
for (const lang of ['he', 'en', 'fr'] as const) {
  test(`apps page ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('hub:locale', l), lang);
    await page.goto('http://localhost:5055/');
    const card = page.locator('a[href*="kavanu-yahad"]').first();
    await expect(card).toBeVisible();
    await page.locator('button', { hasText: { he: 'מה יש בפנים', en: 'What’s inside', fr: 'Voir l’intérieur' }[lang] }).nth(3).click();
    for (let n = 1; n <= 5; n++) {
      await expect(page.locator('#tour-step')).toContainText(String(n));
      if (n < 5) await expect.poll(() => page.locator('#tour-image').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(585);
      await page.waitForTimeout(300);
      const info = await page.evaluate(() => [document.querySelector('#tour-title')!.textContent, document.querySelector('#tour-image')!.getAttribute('src'), document.documentElement.scrollWidth - innerWidth, Math.round(document.querySelector('#tour')!.getBoundingClientRect().bottom), document.querySelector('#tour')!.scrollHeight - document.querySelector('#tour')!.clientHeight]);
      console.log('STEP', lang, n, JSON.stringify(info));
      await page.screenshot({ path: `shots/${lang}/${n}.png` });
      if (n < 5) await page.locator('#tour-next').click();
    }
  });
}
