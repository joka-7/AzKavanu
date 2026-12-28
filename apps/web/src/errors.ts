import {
  GroupFileChangedError,
  GroupFullError,
  GroupInvitationRequiredError,
  GroupStaleError,
  GroupKeyMismatchError,
  GroupUpgradedError,
  GroupVerificationError,
  KeysLockedError,
  NotAGroupFileError,
  PartsTakenError,
  SchemaTooNewError,
  SigningKeyMissingError,
  WrongPassphraseError,
  isInvalidDataError,
} from '@kavanu/core';
import type { strings } from './i18n';
import { AiUnavailableError } from './platform/aiStore';
import { AuthRequiredError } from './platform/googleAuth';
import { DriveHttpError, DriveResponseError } from './platform/googleDrive';

type T = (typeof strings)['en'];

function isNetworkFailure(err: unknown): boolean {
  // fetch rejects with TypeError when offline; an abandoned request is a TimeoutError or AbortError.
  return err instanceof TypeError || (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError'));
}

/** A sentence for the person, in their language, for an error from sync, Drive or groups. */
export function describeError(err: unknown, t: T): string {
  if (err instanceof AuthRequiredError) return t.errSignIn;
  if (err instanceof DriveHttpError) {
    if (err.quotaExceeded) return t.errDriveFull;
    return err.accessDenied ? t.errNoAccess : err.rateLimited ? t.errBusy : t.errDrive(err.status);
  }
  if (err instanceof DriveResponseError) return t.errDriveResponse;
  if (isNetworkFailure(err)) return t.errNetwork;
  if (err instanceof AiUnavailableError) return t.aiUnavailable;
  if (err instanceof GroupFullError) return t.groupFull;
  if (err instanceof PartsTakenError) return t.errPartsTaken;
  if (err instanceof GroupFileChangedError) return t.errFileChanged;
  if (err instanceof NotAGroupFileError) return t.errNotGroup;
  if (err instanceof GroupInvitationRequiredError) return t.errInvitationRequired;
  if (err instanceof GroupStaleError) return t.errStaleGroup;
  if (err instanceof GroupKeyMismatchError) return t.errKeyMismatch;
  if (err instanceof GroupVerificationError) return t.errVerification;
  if (err instanceof GroupUpgradedError) return t.errGroupUpgraded;
  if (err instanceof SigningKeyMissingError) return t.groupKeyMissing;
  if (err instanceof KeysLockedError) return t.signingLocked;
  if (err instanceof WrongPassphraseError) return t.passphraseWrong;
  if (err instanceof SchemaTooNewError) return t.errUpdateApp;
  if (isInvalidDataError(err)) return t.errInvalidData;
  return t.errUnexpected(err instanceof Error ? err.message : String(err));
}
