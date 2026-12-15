import type { Repository } from '@kavanu/core';
import { defaultLocale, type Locale } from './i18n';

/**
 * The language is a choice of one device. It is stored in a setting named for the device, so another
 * device that syncs the same Drive account can never change it. Until a device has its own setting, the
 * account-wide `locale` that earlier versions wrote is what it follows.
 */
const own = (repo: Repository) => `locale:${repo.deviceId}`;

export function deviceLocale(repo: Repository): Locale {
  return repo.setting<Locale>(own(repo), repo.setting<Locale>('locale', defaultLocale()));
}

export function setDeviceLocale(repo: Repository, locale: Locale): Promise<void> {
  return repo.setSetting(own(repo), locale);
}

/** Pins the language this device shows now, so a later change on the account's `locale` does not move it. */
export function pinDeviceLocale(repo: Repository): Promise<void> {
  return repo.seedSetting(own(repo), deviceLocale(repo));
}
