import { expect, test, type Page } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { SharedDrive, person, seedOwner, type PersonOptions } from './shared-drive';

test.skip(({ isMobile }) => !isMobile, 'phone only');
test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);
test.use({ actionTimeout: 15_000 });
mkdirSync('shots', { recursive: true });
const OWNER = 'david@example.com';
const say = (text: string) => { console.log(text); appendFileSync(`shots/log.txt`, `${text}\n`); };
const text = async (page: Page, sel = 'main') => (await page.locator(sel).last().innerText()).replace(/\n+/g, ' | ');
const shot = async (page: Page, name: string) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250); await page.screenshot({ path: `shots/${name}.png` }); };
const overflow = async (page: Page, name: string) => {
  const found = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scrolls = (el: Element | null): boolean => !!el && el !== document.body && (/(auto|scroll|hidden)/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
    return [...document.querySelectorAll('body *')].filter((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width || el.closest('.visually-hidden, .skip-link, svg')) return false;
      return ((b.right > width + 1 || b.left < -1) && !scrolls(el.parentElement)) || (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1);
    }).map((el) => `${el.tagName}.${el.className} "${el.textContent?.slice(0, 30)}"`).slice(0, 4);
  });
  say(`${name}: ${found.length ? `TOO WIDE ${found.join(' ; ')}` : 'fits'}`);
};
/** The whole screen, however long, at the phone's width. */
const whole = async (page: Page, name: string) => {
  await overflow(page, name);
  const before = page.viewportSize()!;
  const h = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const field = document.querySelector('.sheet input[readonly]') as HTMLInputElement | null;
    if (field) field.value = field.value.replace('http://localhost:4173', 'https://kavanu-yahad.vercel.app');
    const body = document.querySelector('.sheet-body');
    return Math.max(document.documentElement.scrollHeight, body ? body.scrollHeight + 190 : 0);
  });
  await page.setViewportSize({ width: before.width, height: Math.max(before.height, h) });
  await shot(page, name);
  await page.setViewportSize(before);
};
const go = async (page: Page, side: 'groups' | 'meetings') => {
  await page.goto('/');
  await page.locator('[data-intro=together]').click();
  await page.locator('.screen-switch button').nth(side === 'meetings' ? 0 : 1).click();
};
const NAMES = { he: ['דף יומי ביחד', 'דוד', 'ערב לימוד'], en: ['Daf Yomi together', 'David', 'Study evening'], fr: ['Daf Yomi ensemble', 'David', 'Soirée d\'étude'] } as const;
type Lang = keyof typeof NAMES;

async function group(owner: Page, L: Lang, closed = false, picture?: string) {
  await go(owner, 'groups');
  await owner.locator('.list-head .btn.primary').click();
  await owner.locator('form input[required][maxlength="80"]').fill(NAMES[L][0]);
  await owner.locator('input[name=group-mode]').nth(1).check();
  await owner.locator('form input[required][maxlength="60"]').fill(NAMES[L][1]);
  if (closed) await owner.locator('input[name=group-access]').nth(1).check();
  if (picture) await whole(owner, picture);
  await owner.locator('form button[type=submit], form .btn.primary').last().click();
  await expect(owner.locator('section.group')).toBeVisible();
}
async function invite(owner: Page): Promise<string> {
  await owner.locator('.group-actions button').first().click();
  await expect(owner.locator('.sheet')).toBeVisible();
  return owner.locator('.sheet input[readonly]').inputValue();
}
const joinButton = (p: Page) => p.locator('form.card button[type=submit]');
const joined = (p: Page) => expect(p.locator('.done-note[role=status]').first()).toBeVisible({ timeout: 40_000 });

test('a group with every default is joined by its link in one press', async ({ browser }) => {
  const drive = new SharedDrive(); seedOwner(drive, OWNER);
  const owner = await person(browser, drive, OWNER);
  await group(owner, 'he', false, 'he-form');
  say(`DEFAULT GROUP: ${drive.log.join(' ; ')}`);
  await whole(owner, 'he-created');
  const link = await invite(owner);
  await whole(owner, 'he-invite-open');
  const j = await person(browser, drive, 'yossi@example.com');
  await j.goto(link);
  await expect(joinButton(j)).toBeVisible();
  await j.locator('form.card input[required]').fill('יוסי');
  await whole(j, 'he-join-1');
  await joinButton(j).click();
  await expect(j.locator('#test-picker')).toHaveAttribute('data-files', '1');
  await shot(j, 'he-join-2-window');
  await j.locator('#pick').click();
  await joined(j);
  say(`JOINED WITH ONE PRESS: ${await text(j)}`);
  await whole(j, 'he-join-3-joined');
  // The owner opens "together" again: the new member is there without anything pressed.
  await owner.goto('/'); await owner.locator('[data-intro=together]').click();
  await owner.locator('.screen-switch button').nth(1).click();
  await expect(owner.getByText('יוסי').first()).toBeVisible({ timeout: 20_000 });
  await whole(owner, 'he-owner-sees-member');
});

test('a closed group stays closed until its owner opens it, and the person is told', async ({ browser }) => {
  const drive = new SharedDrive(); seedOwner(drive, OWNER);
  const owner = await person(browser, drive, OWNER);
  await group(owner, 'he', true);
  const link = await invite(owner);
  say(`CLOSED GROUP: ${drive.log.join(' ; ')}`);
  await whole(owner, 'he-invite-closed');
  const j = await person(browser, drive, 'yossi@example.com');
  await j.goto(link);
  await j.locator('form.card input[required]').fill('יוסי');
  await joinButton(j).click();
  await expect(j.locator('#test-picker')).toHaveAttribute('data-files', '0');
  await j.locator('#close-picker').click();
  await expect(j.locator('.warn-box')).toBeVisible();
  say(`EMPTY WINDOW: ${await text(j)}`);
  await whole(j, 'he-join-empty');
  await owner.locator('.sheet .warn-box button').click();
  await shot(owner, 'he-invite-confirm');
  expect(drive.log.some((x) => x.includes('anyone'))).toBe(false);
  await owner.locator('[role=alertdialog] .btn.danger').click();
  await expect(owner.locator('.sheet .warn-box')).toHaveCount(0);
  say(`OPENED: ${drive.log.at(-1)} ; ${await text(owner, '.sheet')}`);
  await joinButton(j).click();
  await j.locator('#pick').click();
  await joined(j);
  say('JOINED AFTER THE OWNER OPENED IT');
  // Settings: the way back.
  await owner.locator('.sheet-head button').click();
  await owner.locator('.group-actions button').nth(1).click();
  await whole(owner, 'he-settings');
});

async function poll(owner: Page, L: Lang): Promise<string> {
  await go(owner, 'meetings');
  await owner.locator('.list-head .btn.primary').click();
  await owner.locator('form input[required][maxlength="80"]').fill(NAMES[L][2]);
  await owner.locator('form input[required][maxlength="60"]').fill(NAMES[L][1]);
  await owner.locator('form input[type=checkbox]').first().check();
  await owner.locator('form button.session-link').last().click();
  const dates = owner.locator('form input[type=date]');
  await expect(dates).toHaveCount(3);
  for (const [i, d] of ['2027-01-10', '2027-01-12', '2027-01-14'].entries()) await dates.nth(i).fill(d);
  await owner.locator('form .actions .btn.primary').last().click();
  await expect(owner.locator('section.group')).toBeVisible();
  const id = [...drive0(owner).files].filter(([, f]) => !f.hidden && f.name.startsWith('Kavanu ')).at(-1)!;
  const key = JSON.stringify(id[1].content).match(/"pub":"([^"]+)"/)?.[1];
  return `/#join=${id[0]}${key ? `&key=${key}` : ''}`;
}
const drives = new Map<Page, SharedDrive>();
const drive0 = (p: Page) => drives.get(p)!;
/** Taps one answer (0 yes, 1 no, 2 maybe) for each time, without waiting in between. */
const answer = async (p: Page, answers: number[]) => {
  for (const [i, a] of answers.entries()) await p.locator('section.group .access-list li [role=group]').nth(i).locator('.actions button').nth(a).click();
};
const saved = async (p: Page) => { await p.waitForTimeout(300); await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(500); };

for (const [L, tag, dark] of [['he', 'he-IL', false], ['en', 'en-GB', true], ['fr', 'fr-FR', false]] as const) {
  test(`a poll shows who answered what, and keeps quick answers (${L})`, async ({ browser }) => {
    const o: PersonOptions = { lang: tag, dark };
    const drive = new SharedDrive(); seedOwner(drive, OWNER);
    const owner = await person(browser, drive, OWNER, o); drives.set(owner, drive);
    const link = await poll(owner, L);
    await answer(owner, [0, 0, 1]); await saved(owner);
    const people: [string, string, number[]][] = L === 'he'
      ? [['yossi', 'יוסי', [0, 1, 2]], ['noa', 'נועה', [0, 0, 1]], ['ruti', 'רותי', [2, 0, 0]], ['avi', 'אבי', []]]
      : [['yossi', 'Joseph', [0, 1, 2]], ['noa', 'Jean-Christophe', [0, 0, 1]], ['avi', 'Avi', []]];
    for (const [mail, name, answers] of people) {
      const p = await person(browser, drive, `${mail}@example.com`, o);
      await p.goto(link);
      await p.locator('form.card input[required]').fill(name);
      if (mail === 'yossi') await whole(p, `${L}-meeting-join`);
      await joinButton(p).click();
      await p.locator('#pick').click();
      await expect(p.locator('section.group')).toBeVisible({ timeout: 20_000 });
      if (mail === 'yossi') {
        await whole(p, `${L}-poll-before`);
        drive.delay = 400; // A slowish network, and three answers one after the other.
        await answer(p, answers);
        say(`${L} QUICK: marked at once ${await p.locator('section.group .access-list button[aria-pressed=true]').count()} of 3`);
        await p.waitForTimeout(9000);
        drive.delay = 0;
        say(`${L} QUICK: marked after saving ${await p.locator('section.group .access-list button[aria-pressed=true]').count()} of 3`);
        await p.locator('section.group .btn.primary').last().click();
      } else if (answers.length) {
        await answer(p, answers); await saved(p);
        await p.locator('section.group button.btn.primary').last().click();
        await expect(p.locator('.poll-times')).toBeVisible();
      }
      if (mail === 'noa') { await p.waitForTimeout(500); await whole(p, `${L}-poll-member`); }
    }
    await owner.goto('/'); await owner.locator('[data-intro=together]').click();
    await owner.locator('.screen-switch button').nth(0).click();
    await expect(owner.getByText(people.at(-1)![1]).first()).toBeVisible({ timeout: 20_000 });
    await owner.waitForTimeout(800);
    say(`${L} OWNER SEES: ${await text(owner)}`);
    await whole(owner, `${L}-poll-owner`);
  });
}

test('first time, blocked, closed, expired and slow', async ({ browser }) => {
  const drive = new SharedDrive(); seedOwner(drive, OWNER);
  const owner = await person(browser, drive, OWNER);
  await group(owner, 'he');
  const link = await invite(owner);
  const fresh = await person(browser, drive, 'new@example.com', { connected: false });
  await fresh.goto(link);
  await fresh.locator('form.card input[required]').fill('נועה');
  await whole(fresh, 'he-first-time');
  await joinButton(fresh).click();
  await fresh.locator('#pick').click();
  await joined(fresh);
  say(`FIRST TIME: one press, Google windows ${await fresh.evaluate(() => (window as never as { __googleWindows: number }).__googleWindows)} + the file window`);
  for (const google of ['popup_failed_to_open', 'popup_closed'] as const) {
    const p = await person(browser, drive, 'b@example.com', { connected: false, google });
    await p.goto(link);
    await p.locator('form.card input[required]').fill('בן');
    await joinButton(p).click();
    await expect(p.locator('form.card [role=alert]')).toBeVisible();
    say(`${google}: ${await text(p, 'form.card [role=alert]')} ; banner ${await p.locator('.reconnect-note').count()}`);
    await whole(p, `he-${google}`);
  }
  const old = await person(browser, drive, 'e@example.com', { expired: true });
  await old.goto(link);
  await old.locator('form.card input[required]').fill('אלי');
  await joinButton(old).click();
  await old.locator('#pick').click();
  await joined(old);
  say('EXPIRED SIGN-IN: joined with one press');
  const slow = await person(browser, drive, 'slow@example.com');
  await slow.goto(link);
  await slow.locator('form.card input[required]').fill('רותי');
  await slow.waitForTimeout(1200);
  drive.delay = 1200;
  await joinButton(slow).click();
  await slow.waitForTimeout(600);
  await whole(slow, 'he-slow-1');
  await slow.locator('#pick').click({ timeout: 30_000 });
  const t = Date.now();
  await slow.waitForTimeout(1500);
  await whole(slow, 'he-slow-2');
  await joined(slow);
  say(`SLOW (1.2 s a request): ${Date.now() - t} ms after the file window`);
});

for (const [L, tag] of [['he', 'he-IL'], ['en', 'en-GB'], ['fr', 'fr-FR']] as const) for (const narrow of [false, true]) {
  // Narrow phones at the largest text in light, ordinary ones in dark.
  test(`joining screens fit (${L}, ${narrow ? 'narrow, largest text' : 'dark'})`, async ({ browser }) => {
    const n = `${L}-${narrow ? 'narrow' : 'dark'}`;
    const o: PersonOptions = narrow ? { lang: tag, width: 320, height: 640, large: true } : { lang: tag, dark: true };
    const drive = new SharedDrive(); seedOwner(drive, OWNER);
    const owner = await person(browser, drive, OWNER, o);
    await group(owner, L, true, `${n}-form`);
    const link = await invite(owner);
    await owner.waitForTimeout(600);
    await whole(owner, `${n}-invite-closed`);
    const j = await person(browser, drive, 'yossi@example.com', { ...o, connected: false });
    await j.goto(link);
    await j.locator('form.card input[required]').fill('Jean-Christophe');
    await whole(j, `${n}-join`);
    await joinButton(j).click();
    await j.locator('#close-picker').click();
    await expect(j.locator('.warn-box')).toBeVisible();
    await whole(j, `${n}-join-empty`);
    await owner.locator('.sheet .warn-box button').click();
    await owner.locator('[role=alertdialog] .btn.danger').click();
    await expect(owner.locator('.sheet .warn-box')).toHaveCount(0);
    await joinButton(j).click();
    await j.locator('#pick').click();
    await joined(j);
    await whole(j, `${n}-joined`);
  });
}
