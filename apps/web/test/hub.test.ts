import { APP_BASE, HUB_URL } from '@kavanu/core';
import { describe, expect, it } from 'vitest';
import hub from '../../hub/hub.js?raw';

describe('the page of the author’s apps (apps/hub)', () => {
  it.each(Object.entries(APP_BASE))('links to %s at the address Az Kavanu links to', (_name, address) => {
    expect(hub).toContain(`url: '${address}'`);
  });

  it('links to Az Kavanu itself at the address the apps send people back to', () => {
    expect(hub).toContain("url: 'https://kavanu-yahad.vercel.app'");
  });

  it('is the page the settings link to, at a Vercel address of its own', () => {
    expect(HUB_URL).toMatch(/^https:\/\/[a-z0-9-]+\.vercel\.app$/);
  });

  it('describes every app it links to in all three languages', () => {
    const apps = [...hub.matchAll(/\{ id: '(\w+)'/g)].map((found) => found[1]);
    expect(apps).toHaveLength(5);
    for (const app of apps) {
      expect(hub.match(new RegExp(`\\b${app}: \\[`, 'g'))).toHaveLength(3);
    }
  });
});
