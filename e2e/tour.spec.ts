import { expect, test, type Locator } from '@playwright/test';

test.use({ deviceScaleFactor: 2, timezoneId: 'Asia/Jerusalem', locale: 'he-IL' });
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

const TEXT = [
  'כאן מתחילים: מוסיפים מסלול, כמו דף יומי, משנה או הלכה.',
  'הלוח מראה מה ללמוד בכל יום. סיימתם? לחצו על העיגול ליד הלימוד.',
  'כאן המסלולים שלכם, וגם ההתקדמות: הרצף ומה אפשר להשלים.',
  'כאן לומדים עם חברותא או קבוצה וקובעים פגישות, אחרי חיבור Google Drive.',
  'כאן מחברים Google Drive ומשנים שפה וגודל טקסט. גם ההסבר הזה מחכה כאן.',
];
const TAB = (n: number) => `.tabs .tab:nth-child(${n})`;

for (const [name, width, height, largest, tracks] of [['a-new', 390, 780, false, false], ['b-new-small-large', 320, 568, true, false], ['c-tracks', 390, 780, false, true], ['d-tracks-small-large', 320, 568, true, true]] as const) {
  test(name, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date('2026-12-29T19:30:00Z'));
    await page.addInitScript(() => {
      localStorage.setItem('azk.tourSeen', '1');
      localStorage.setItem('azk.installDismissed', '1');
      localStorage.setItem('azk.backupAskedAt', String(Date.parse('2026-12-29T00:00:00Z')));
    });
    const press = (b: Locator) => b.evaluate((el: HTMLElement) => el.click());
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await press(page.locator('.topbar .icon-btn'));
    if (largest) await press(page.getByRole('button', { name: 'גדול יותר', exact: true }));
    if (tracks) await page.locator('input[type=file]:not([aria-label])').setInputFiles({ name: 'k.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved())) });
    await page.waitForTimeout(500);
    const steps = [
      tracks ? { go: TAB(2), mark: '.list-head .btn.primary', top: '' } : { go: TAB(1), mark: '.empty .btn', top: '' },
      tracks ? { go: TAB(1), mark: '.session button[aria-pressed]', top: '.study-head' } : { go: TAB(1), mark: TAB(1), top: 'month' },
      { go: TAB(2), mark: TAB(2), top: '' },
      { go: TAB(3), mark: TAB(3), top: '' },
      { go: '.topbar .icon-btn', mark: '.topbar .icon-btn', top: '' },
    ];
    for (const [i, step] of steps.entries()) {
      await page.evaluate(() => document.getElementById('intro')?.remove());
      await press(page.locator(step.go));
      await expect(page.locator(step.mark).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const info = await page.evaluate(({ step, say, n, total }) => {
        (document.activeElement as HTMLElement | null)?.blur();
        const P = '#7b1fa2';
        const root = document.createElement('div');
        root.id = 'intro';
        root.dir = 'rtl';
        root.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:hidden';
        const tabsTop = document.querySelector('.tabs')!.getBoundingClientRect().top;
        const btn = 'min-height:44px;border-radius:12px;font-family:inherit;font-weight:700;font-size:1.05rem;border:2px solid #fff;padding:4px 14px;';
        root.innerHTML = `
          <div id="bar" style="position:absolute;left:0;right:0;bottom:${innerHeight - tabsTop}px;box-sizing:border-box;background:${P};color:#fff;border-top:3px solid #fff;border-radius:18px 18px 0 0;padding:6px 16px 10px;box-shadow:0 -4px 16px rgba(0,0,0,.25)">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:.9rem;font-weight:700"><span>הסבר ${n} מתוך ${total}</span><span style="text-decoration:underline;font-size:1rem;padding:6px 4px">סגירה</span></div>
            <p style="margin:2px 0 8px;font-size:1.05rem;line-height:1.4;font-weight:600;color:#fff">${say}</p>
            <div style="display:flex;gap:10px">${n > 1 ? `<button style="${btn}flex:0 0 auto;background:transparent;color:#fff">הקודם</button>` : ''}<button style="${btn}flex:1;background:#fff;color:${P}">${n === total ? 'סיימתי' : 'הבא'}</button></div>
          </div>`;
        document.body.append(root);
        const bar = document.getElementById('bar')!.getBoundingClientRect();
        // Room under the page for the bar, so that everything can still be scrolled out from behind it.
        const shell = document.querySelector('.shell') as HTMLElement;
        shell.style.paddingBottom = `${innerHeight - bar.top + 24}px`;
        const head = document.querySelector('.topbar')!.getBoundingClientRect().height;
        const main = document.querySelector('main')!;
        window.scrollTo(0, document.documentElement.scrollHeight);
        const lastBottom = Math.max(...[...main.querySelectorAll('.card, .empty, ul, button')].map((e) => e.getBoundingClientRect().bottom));
        window.scrollTo(0, 0);
        const month = [...main.querySelectorAll('.card')].find((c) => c.querySelector('[role=grid], table, .month, .cal'));
        const first = step.top === 'month' ? (month ?? [...main.querySelectorAll('.card')].at(-1)) : step.top ? main.querySelector(step.top) : null;
        if (first) window.scrollTo(0, first.getBoundingClientRect().top + scrollY - head - 6);
        const el = document.querySelector(step.mark)!;
        let r = el.getBoundingClientRect();
        if (!step.mark.startsWith('.t') && (r.bottom + 12 > bar.top || r.top < head)) {
          window.scrollBy(0, r.top - head - 24);
          r = el.getBoundingClientRect();
        }
        const pad = step.mark.startsWith('.tabs') ? 0 : 6;
        const f = { l: Math.max(4, r.left - pad), t: Math.max(4, r.top - pad), r: Math.min(innerWidth - 4, r.right + pad), b: Math.min(innerHeight - 4, r.bottom + pad) };
        const mark = document.createElement('div');
        mark.style.cssText = `position:absolute;left:${f.l}px;top:${f.t}px;width:${f.r - f.l}px;height:${f.b - f.t}px;box-sizing:border-box;border:4px solid ${P};border-radius:14px;outline:2px solid #fff;box-shadow:0 0 0 2000px rgba(12,12,20,.16)`;
        root.prepend(mark);
        const cal = first?.getBoundingClientRect();
        return { free: Math.round(bar.top - head), bar: Math.round(bar.height), markCovered: f.b > bar.top && f.t < bar.bottom - 1 && !step.mark.startsWith('.tabs'), tabsGap: Math.round(f.t - bar.bottom), lastReachable: lastBottom <= bar.top, contentTo: cal ? [Math.round(cal.top), Math.round(cal.bottom), Math.round(bar.top)] : null };
      }, { step, say: TEXT[i]!, n: i + 1, total: 5 });
      console.log('STEP', name, i + 1, JSON.stringify(info));
      await page.screenshot({ path: `shots/${name}/${i + 1}.png` });
      await page.evaluate(() => { (document.querySelector('.shell') as HTMLElement).style.paddingBottom = ''; });
    }
  });
}
