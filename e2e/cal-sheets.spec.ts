import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.skip(({ isMobile }) => !isMobile, 'phone only');
const SHEETS: [string, string, [string, string][]][] = [
  ['1', 'הוספה ליומן', [['add-today-1', 'היום: קודם בוחרים'], ['add-today-2', 'היום: ואז היומן'], ['add-after', 'הצעה: מסך אחד']]],
  ['2', 'המסלולים', [['tracks-today', 'היום'], ['tracks-after', 'הצעה']]],
  ['3', 'הלוח, בפעם הראשונה אחרי השינוי', [['luach-today', 'היום'], ['luach-after', 'הצעה: הודעה חד פעמית']]],
  ['4', 'עריכת מסלול', [['form-today', 'היום'], ['form-after', 'הצעה']]],
  ['5', 'פגישה', [['meeting-today', 'היום'], ['meeting-after', 'הצעה']]],
  ['6', 'הגדרות', [['settings-today', 'היום'], ['settings-after', 'הצעה']]],
];
for (const [file, title, parts] of SHEETS) {
  test(`sheet ${file}`, async ({ page }) => {
    await page.goto('/');
    await page.setViewportSize({ width: parts.length * 420 + 30, height: 900 });
    await page.evaluate(({ title, parts }) => {
      document.body.innerHTML = `<div dir="rtl" style="background:#fff;color:#1d1f24;padding:26px 30px 30px"><h1 style="font-size:32px;margin:0 0 18px">${title}</h1><div style="display:flex;gap:30px;align-items:flex-start">${parts.map(([src, cap]) => `<figure style="margin:0;width:390px"><figcaption style="font:600 21px var(--font-sans);margin-bottom:10px">${cap}</figcaption><img src="${src}" style="width:390px;display:block;border:1px solid #bbb;border-radius:14px"></figure>`).join('')}</div></div>`;
    }, { title, parts: parts.map(([f, c]) => [`data:image/png;base64,${readFileSync(`shots/${f}.png`).toString('base64')}`, c]) });
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `shots/sheet-${file}.png`, fullPage: true });
  });
}
