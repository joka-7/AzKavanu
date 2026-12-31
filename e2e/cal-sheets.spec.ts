import { test } from '@playwright/test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

/** Side by side: every screen of one look. */
const looks = ['he-light', 'he-dark', 'en-light', 'en-dark', 'fr-light', 'fr-dark', 'he-narrow', 'en-narrow', 'fr-narrow'];
const sheets: [string, string[]][] = [...looks.map((l): [string, string[]] => [l, readdirSync('shots').filter((f) => f.startsWith(`${l}-`)).sort()]), ['more', ['hours-add.png', 'new-form.png', 'new-saved.png']]];
for (const [name, files] of sheets) {
  test(`sheet ${name}`, async ({ page }) => {
    await page.goto('/');
    await page.setViewportSize({ width: files.length * 410 + 20, height: 900 });
    await page.evaluate((srcs) => {
      document.body.innerHTML = `<div style="background:#999;padding:20px;display:flex;gap:20px;align-items:flex-start">${srcs.map((s) => `<img src="${s}" style="width:390px;display:block">`).join('')}</div>`;
    }, files.filter((f) => existsSync(`shots/${f}`)).map((f) => `data:image/png;base64,${readFileSync(`shots/${f}`).toString('base64')}`));
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    await page.waitForTimeout(200);
    await page.screenshot({ path: `shots/sheet-${name}.png`, fullPage: true, scale: 'css' });
  });
}
