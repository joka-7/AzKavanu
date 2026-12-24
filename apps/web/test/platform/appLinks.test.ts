import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_LINK_HOST, appLinkHash } from '../../src/platform/appLinks';

const read = (path: string) => readFileSync(`${import.meta.dirname}/../../${path}`, 'utf8');

describe('appLinkHash', () => {
  it.each([
    [`https://${APP_LINK_HOST}/#done=a&day=2026-01-02`, '#done=a&day=2026-01-02'],
    [`https://${APP_LINK_HOST}/`, null],
    ['https://example.com/#done=a', null],
    [`http://${APP_LINK_HOST}/#done=a`, null],
    ['not a link', null],
  ])('reads %s', (url, hash) => {
    expect(appLinkHash(url)).toBe(hash);
  });
});

describe('the Android app link', () => {
  it('asks for the website whose proof names this app', () => {
    const [proof] = JSON.parse(read('public/.well-known/assetlinks.json')) as { target: { package_name: string } }[];
    expect(read('android/app/build.gradle')).toContain(`applicationId "${proof?.target.package_name}"`);
    expect(read('android/app/src/main/AndroidManifest.xml')).toContain(`android:host="${APP_LINK_HOST}"`);
  });
});
