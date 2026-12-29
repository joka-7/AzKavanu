import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, timezoneId: 'Asia/Jerusalem', locale: 'he-IL' });
test.skip(({ isMobile }) => !isMobile, 'phone pictures');

const STEPS = [
  { at: '.empty .btn', say: 'כאן מתחילים: מוסיפים מסלול, כמו דף יומי, משנה או הלכה.' },
  { at: '.tabs .tab:nth-child(1)', say: 'הלוח מראה מה ללמוד בכל יום. כשסיימתם, לחצו על העיגול ליד הלימוד.' },
  { at: '.tabs .tab:nth-child(2)', say: 'כאן כל המסלולים שלכם וההתקדמות: הרצף, מה נלמד ומה אפשר להשלים.' },
  { at: '.tabs .tab:nth-child(3)', say: 'כאן לומדים עם חברותא או קבוצה, וקובעים פגישות. צריך לחבר קודם Google Drive.' },
  { at: '.topbar .icon-btn', say: 'בהגדרות מחברים Google Drive, ומשנים שפה וגודל טקסט. גם ההסבר הזה מחכה שם.' },
];

test('introduction', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T19:30:00Z'));
  await page.addInitScript(() => {
    localStorage.setItem('azk.tourSeen', '1');
    localStorage.setItem('azk.installDismissed', '1');
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.locator('.empty .btn')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'shots/plain.png' });
  for (const [i, step] of STEPS.entries()) {
    const box = await page.evaluate(({ step, n, total }) => {
      document.getElementById('intro')?.remove();
      const P = '#7b1fa2';
      const r = document.querySelector(step.at)!.getBoundingClientRect();
      const pad = 6;
      const f = { l: Math.max(5, r.left - pad), t: Math.max(5, r.top - pad), r: Math.min(innerWidth - 5, r.right + pad), b: Math.min(innerHeight - 5, r.bottom + pad) };
      const root = document.createElement('div');
      root.id = 'intro';
      root.dir = 'rtl';
      root.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:hidden;font-family:inherit';
      const above = f.t > innerHeight / 2 && step.at !== '.empty .btn';
      const btn = 'min-height:48px;border-radius:12px;font:700 17px inherit;font-family:inherit;border:2px solid #fff;';
      root.innerHTML = `
        <div style="position:absolute;left:${f.l}px;top:${f.t}px;width:${f.r - f.l}px;height:${f.b - f.t}px;box-sizing:border-box;border:4px solid ${P};border-radius:14px;outline:2px solid #fff;box-shadow:0 0 0 2000px rgba(12,12,20,.62)"></div>
        <div id="win" style="position:absolute;left:14px;right:14px;${above ? `bottom:${innerHeight - f.t + 18}px` : `top:${f.b + 18}px`};box-sizing:border-box;background:${P};color:#fff;border:2px solid #fff;border-radius:18px;padding:14px 18px 18px;box-shadow:0 10px 30px rgba(0,0,0,.5)">
          <div style="position:absolute;left:${(f.l + f.r) / 2 - 14 - 2 - 11}px;${above ? 'bottom:-13px' : 'top:-13px'};width:0;height:0;border:11px solid transparent;border-top-width:${above ? 12 : 0}px;border-bottom-width:${above ? 0 : 12}px;border-${above ? 'top' : 'bottom'}-color:${P}"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:15px;font-weight:700"><span>הסבר ${n} מתוך ${total}</span><span style="text-decoration:underline;font-size:17px;padding:8px 4px">סגירה</span></div>
          <p style="margin:8px 0 16px;font-size:19px;line-height:1.5;font-weight:600;color:#fff">${step.say}</p>
          <div style="display:flex;gap:12px">${n > 1 ? `<button style="${btn}flex:0 0 96px;background:transparent;color:#fff">הקודם</button>` : ''}<button style="${btn}flex:1;background:#fff;color:${P}">${n === total ? 'סיימתי' : 'הבא'}</button></div>
        </div>`;
      document.body.append(root);
      const w = document.getElementById('win')!.getBoundingClientRect();
      return { frame: f, win: [w.top, w.bottom], clear: above ? w.bottom <= f.t : w.top >= f.b, inside: w.top >= 0 && w.bottom <= innerHeight };
    }, { step, n: i + 1, total: STEPS.length });
    console.log('STEP', i + 1, JSON.stringify(box));
    await page.screenshot({ path: `shots/${i + 1}.png` });
  }
});
