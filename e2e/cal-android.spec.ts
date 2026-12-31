import { expect, test, type Page } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';

/** The web build as the Android app runs it, over a stand-in for the phone's plugins. Run once on main and once on the branch: the two must be the same. */
const OUT = process.env.OUT!;
mkdirSync(OUT, { recursive: true });
test.use({ baseURL: process.env.BASE!, viewport: { width: 390, height: 1500 }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', actionTimeout: 10_000 });
const say = (text: string) => { console.log(text); appendFileSync(`${OUT}/log.txt`, `${text}\n`); };
const shot = async (page: Page, name: string) => {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
};
test('the Android app', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.addInitScript(() => {
    localStorage.setItem('azk.tourSeen', '1');
    localStorage.setItem('azk.backupAskedAt', String(Date.now()));
    const w = window as any;
    w.__calls = [];
    w.androidBridge = { postMessage: () => {} };
    const answers: Record<string, unknown> = { checkPermissions: { display: 'granted' }, requestPermissions: { display: 'granted' }, checkExactNotificationSetting: { exact_alarm: 'granted' }, getPending: { notifications: [] } };
    const header = (name: string, methods: string[]) => ({ name, methods: methods.map((m) => ({ name: m, rtype: m === 'addListener' ? 'callback' : 'promise' })) });
    w.Capacitor = {
      PluginHeaders: [header('LocalNotifications', ['checkPermissions', 'requestPermissions', 'checkExactNotificationSetting', 'changeExactNotificationSetting', 'getPending', 'schedule', 'cancel', 'addListener', 'removeListener'])],
      nativePromise: async (plugin: string, method: string, o: any) => {
        if (method === 'schedule' || method === 'cancel') w.__calls.push(`${plugin}.${method} ${JSON.stringify(o.notifications.slice(0, 3).map((n: any) => [n.title, n.body, n.schedule?.at]))} of ${o.notifications.length}`);
        return answers[method] ?? {};
      },
      nativeCallback: () => 'id',
    };
  });
  page.on('pageerror', (e) => say(`PAGE ERROR ${e.message}`));
  await page.goto('/');
  await page.locator('[data-intro=study]').click();
  await page.locator('[data-intro=new-track]').click();
  await page.locator('.category').last().click();
  await page.locator('form.card input[maxlength="120"]').first().fill('גיטרה');
  await page.locator('form.card select').filter({ has: page.locator('option[value=fixed]') }).selectOption('fixed');
  await page.evaluate(() => { document.querySelector<HTMLDetailsElement>('details.form-more')!.open = true; });
  await shot(page, '1-form');
  await page.locator('form.card button[type=submit]').click();
  await expect(page.locator('.track-list li')).toHaveCount(1);
  await shot(page, '2-tracks');
  await page.locator('.track-list .session-link').click();
  await shot(page, '3-choice');
  await page.locator('.choice-row').first().click();
  await shot(page, '4-reminder');
  await page.locator('.sheet .btn.primary').click();
  await page.waitForTimeout(600);
  await shot(page, '5-reminder-saved');
  await page.locator('.sheet-head button').click();
  await page.locator('.track-list .session-link').click();
  await page.locator('.choice-row').nth(1).click();
  await shot(page, '6-event');
  await page.locator('.sheet-head button').click();
  await page.locator('.track-list .more-btn').click();
  await shot(page, '7-edit');
  await page.locator('form.card button[type=submit]').click();
  await page.locator('.topbar .icon-btn').click();
  await page.waitForTimeout(400);
  await shot(page, '8-settings');
  await page.locator('[data-intro=calendar]').click();
  await page.locator('.session .more-btn').first().click();
  await shot(page, '9-calendar');
  for (const c of await page.evaluate(() => (window as any).__calls as string[])) say(c);
});
