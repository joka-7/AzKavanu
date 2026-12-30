import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

async function dismissInstallBanner(page: Page) {
  // The introduction opens on a first visit, over everything else.
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  const notNow = page.getByRole('button', { name: 'Not now' });
  if (await notNow.isVisible()) await notNow.click();
}

/** Resolves once the app's IndexedDB holds a day marked done: the save follows the screen by a moment. */
async function savedDone(page: Page) {
  await page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        const open = indexedDB.open('kavanu');
        open.onsuccess = () => {
          const keys = open.result.transaction('kv').objectStore('kv').getAll();
          keys.onsuccess = () => {
            const docs = keys.result as { records?: Record<string, { done?: boolean }> }[];
            resolve(docs.some((d) => Object.values(d.records ?? {}).some((r) => r.done === true)));
            open.result.close();
          };
          keys.onerror = () => resolve(false);
        };
        open.onerror = () => resolve(false);
      }),
  );
}

async function addTrack(page: Page, title: string) {
  await page.getByRole('button', { name: 'My study', exact: true }).click();
  await page.getByRole('button', { name: 'New track' }).click();
  await page.getByRole('button', { name: /Something else/ }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(title)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await dismissInstallBanner(page);
});

test('a track added and marked done today is still done after a reload', async ({ page }) => {
  await addTrack(page, 'Psalms');
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  const done = page.getByRole('button', { name: /Psalms/ }).filter({ has: page.locator('svg') }).first();
  await done.click();
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  await savedDone(page);

  await page.reload();
  await expect(page.getByRole('button', { name: /Psalms/ }).first()).toHaveAttribute('aria-pressed', 'true');
});

test('an export can be imported into a fresh browser', async ({ page, browser }) => {
  await addTrack(page, 'Mishnah review');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export as JSON' }).click()]);
  const file = await download.path();

  const fresh = await browser.newPage();
  await fresh.goto('/');
  await dismissInstallBanner(fresh);
  await fresh.getByRole('button', { name: 'Settings', exact: true }).click();
  await fresh.locator('input[type=file]:not([aria-label])').setInputFiles(file);
  await expect(fresh.getByText(/^Imported\./)).toBeVisible();
  await fresh.getByRole('button', { name: 'My study', exact: true }).click();
  await expect(fresh.getByText('Mishnah review')).toBeVisible();
  await fresh.close();
});

test('switching to Hebrew lays the app out right to left', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'עברית' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
});

test('the progress page of a track does not scroll sideways, in either calendar', async ({ page }) => {
  await addTrack(page, 'Psalms');
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: /Psalms/ }).click();
  await expect(page.getByRole('heading', { name: 'Psalms' })).toBeVisible();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);

  // The calendar is chosen in the settings, not on this screen.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Hebrew', exact: true }).click();
  await page.getByRole('button', { name: 'My study', exact: true }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: /Psalms/ }).click();
  await expect(page.getByText(/\d{4}$/).first()).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('the introduction opens on a first visit, not again after it is closed, and from the settings', async ({ browser }) => {
  const page = await browser.newPage();
  const intro = page.getByRole('dialog', { name: 'How the app works' });
  await page.goto('/');
  await expect(intro.getByText('1 of 5')).toBeVisible();
  for (const [step, heading] of [[2, 'December|January|February|March|April|May|June|July|August|September|October|November'], [3, 'Tracks'], [4, 'Meetings'], [5, 'Language']] as const) {
    await intro.getByRole('button', { name: 'Next' }).click();
    await expect(intro.getByText(`${step} of 5`)).toBeVisible();
    // The app under it is inert, so its headings are found by their text and not by their role.
    await expect(page.locator('main h2').filter({ hasText: new RegExp(heading) }).first()).toBeVisible();
  }
  await intro.getByRole('button', { name: 'Done' }).click();
  await expect(intro).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add your first track' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Az Kavanu' })).toBeVisible();
  await expect(intro).toBeHidden();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'How the app works' }).click();
  await intro.getByRole('button', { name: 'Next' }).click();
  await expect(intro.getByText('2 of 5')).toBeVisible();
  await page.goBack();
  await expect(intro).toBeHidden();
  await expect(page.getByRole('heading', { name: 'About Az Kavanu' })).toBeVisible();
  await page.close();
});

for (const size of ['normal', 'larger'] as const) {
  test(`the introduction never covers what it marks, at the ${size} text size on a small phone`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    if (size === 'larger') await page.getByRole('button', { name: 'Larger', exact: true }).click();
    await page.getByRole('button', { name: 'How the app works' }).click();
    const intro = page.getByRole('dialog', { name: 'How the app works' });
    const box = async (selector: string) => {
      const found = await page.locator(selector).boundingBox();
      if (!found) throw new Error(`${selector} is not on the screen`);
      return found;
    };
    for (const step of [1, 2, 3, 4, 5]) {
      await expect(intro.getByText(`${step} of 5`)).toBeVisible();
      // The frame reaches its place within a few frames of the screen's own drawing.
      await expect(async () => {
        const [bar, frame, tabs] = [await box('.intro'), await box('.intro-frame'), await box('.tabs')];
        expect(bar.y + bar.height).toBeLessThanOrEqual(tabs.y + 1);
        expect(frame.y + frame.height <= bar.y || frame.y >= bar.y + bar.height - 1).toBe(true);
        expect(frame.y).toBeGreaterThanOrEqual(0);
      }).toPass();
      if (step < 5) await intro.getByRole('button', { name: 'Next' }).click();
    }
  });
}

test('Back closes what is open before it leaves the tab, and asks before dropping a filled form', async ({ page }) => {
  await addTrack(page, 'Psalms');
  await page.getByRole('button', { name: /Reminder or calendar/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Tracks' })).toBeVisible();

  await page.getByRole('button', { name: 'Edit: Psalms' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Tehillim');
  await page.goBack();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Tehillim');
  await page.goBack();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('button', { name: 'Edit: Psalms' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('button', { name: 'Calendar', exact: true })).toHaveAttribute('aria-current', 'page');
});

test.describe('with the service worker on', () => {
  test.use({ serviceWorkers: 'allow' });

  const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };

  /** Serves the build, and can publish a new version of it: Playwright cannot intercept the browser's own check of `sw.js`. */
  async function serveBuild() {
    const dist = join(test.info().config.rootDir, '../apps/web/dist');
    let version = '';
    const server = createServer((req, res) => {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      readFile(join(dist, path === '/' ? 'index.html' : path)).then(
        (body) => {
          res.writeHead(200, { 'content-type': TYPES[extname(path === '/' ? 'index.html' : path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
          res.end(path === '/sw.js' ? `${body.toString()}\n${version}` : body);
        },
        () => res.writeHead(404).end(),
      );
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    return { url: `http://localhost:${(server.address() as AddressInfo).port}/`, publish: () => (version = '// newer'), close: () => server.close() };
  }

  test('the app opens offline, and moves to a new version once one is published', async ({ page, context }) => {
    const build = await serveBuild();
    try {
      await page.goto(build.url);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

      await context.setOffline(true);
      await page.reload();
      await expect(page.getByRole('button', { name: 'My study', exact: true })).toBeAttached();
      await context.setOffline(false);

      // The app starts listening for its return to view once the worker is registered.
      await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated');
      build.publish();
      const reloaded = page.waitForEvent('load');
      await expect(async () => {
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await Promise.race([reloaded, page.waitForTimeout(1000).then(() => Promise.reject(new Error('not reloaded yet')))]);
      }).toPass({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: 'My study', exact: true })).toBeAttached();
    } finally {
      build.close();
    }
  });
});

test('a track made by a chat app is pasted in, reviewed and saved with a link for its step', async ({ page }) => {
  const plan = { title: 'Python', study: { kind: 'steps', steps: [{ title: 'Variables', url: 'https://docs.python.org/3/' }] }, when: { type: 'daily' } };
  await page.getByRole('button', { name: 'My study', exact: true }).click();
  await page.getByRole('button', { name: 'New track' }).click();
  await page.getByRole('button', { name: 'Create a track with AI' }).click();
  await page.getByLabel('Paste the answer here').fill(`Here it is: ${JSON.stringify(plan)}`);
  await page.getByRole('button', { name: 'Show the track' }).click();
  await expect(page.getByLabel('Name of step 1')).toHaveValue('Variables');
  await page.getByRole('button', { name: 'Save' }).click();

  await page.getByRole('button', { name: 'Calendar', exact: true }).click();

  await expect(page.getByText('Variables').first()).toBeVisible();
  await expect(page.locator('a[href="https://docs.python.org/3/"]').first()).toBeVisible();
});

test('a day learned in Shas Radar comes back to the same tab, with its session kept', async ({ page, context }) => {
  // Stands in for Shas Radar: one button that sends "done" back, as its reader does.
  await context.route('https://shas-radar.vercel.app/**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const back = `http://localhost:4173/#done=${query.get('kavanu')}&day=${query.get('day')}`;
    return route.fulfill({ contentType: 'text/html', body: `<button onclick="location.href='${back}'">Back</button>` });
  });
  await page.getByRole('button', { name: 'My study', exact: true }).click();
  await page.getByRole('button', { name: 'New track' }).click();
  await page.getByRole('combobox').or(page.getByRole('searchbox')).or(page.getByLabel('What do you want to study?')).first().fill('Daf Yomi');
  await page.getByRole('button', { name: /^Daf Yomi/ }).first().click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.evaluate(() => sessionStorage.setItem('kept', 'yes'));
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();

  await page.getByRole('link', { name: 'Open in Shas Radar' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Mark as done' }).click();

  await expect(page.getByRole('button', { name: /^Mark as not done.*Daf Yomi|Daf Yomi/ }).and(page.locator('[aria-pressed=true]'))).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('kept'))).toBe('yes');
  expect(context.pages()).toHaveLength(1);
});
