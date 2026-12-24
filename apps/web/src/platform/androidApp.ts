import { App } from '@capacitor/app';
import { z } from '@kavanu/core';
import { isNative } from './notifications';

/** The signed app of the latest release, published by the Android release workflow. */
export const ANDROID_APP_URL = 'https://github.com/joka-7/AzKavanu/releases/latest/download/AzKavanu.apk';
const LATEST_RELEASE_API = 'https://api.github.com/repos/joka-7/AzKavanu/releases/latest';
const releaseSchema = z.object({ tag_name: z.string().regex(/^android-\d+(\.\d+)*$/) });

/** An Android phone's browser: the one place the app's file is of use. */
export const isAndroidBrowser = (): boolean => !isNative && /android/i.test(navigator.userAgent);

/** Whether version `a` comes after `b`; both are numbers separated by dots. */
export function isNewer(a: string, b: string): boolean {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export interface VersionSource {
  installed(): Promise<string>;
  /** The latest release as GitHub describes it; untrusted. */
  latestRelease(): Promise<unknown>;
}

const published: VersionSource = {
  installed: async () => (await App.getInfo()).version,
  latestRelease: async () => {
    const res = await fetch(LATEST_RELEASE_API, { credentials: 'omit', signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return res.json();
  },
};

/** The version of the published app when it is newer than this one, otherwise null. */
export async function newerVersion(source: VersionSource = published): Promise<string | null> {
  const latest = releaseSchema.parse(await source.latestRelease()).tag_name.replace('android-', '');
  return isNewer(latest, await source.installed()) ? latest : null;
}
