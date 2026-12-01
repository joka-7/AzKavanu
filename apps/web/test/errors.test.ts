import { GroupFileChangedError, GroupFullError, GroupKeyMismatchError, GroupUpgradedError, GroupVerificationError, NotAGroupFileError, SchemaTooNewError, SigningKeyMissingError, parseGroupDoc } from '@kavanu/core';
import { describe, expect, it } from 'vitest';
import { describeError } from '../src/errors';
import { strings } from '../src/i18n';
import { AuthRequiredError } from '../src/platform/googleAuth';
import { DriveHttpError, DriveResponseError } from '../src/platform/googleDrive';

function zodError(): unknown {
  try {
    parseGroupDoc({ schemaVersion: 1, records: { meta: { kind: 'meta' } } });
  } catch (err) {
    return err;
  }
  throw new Error('expected parseGroupDoc to throw');
}

describe('describeError', () => {
  const t = strings.en;
  it.each<[string, unknown, string]>([
    ['an expired sign-in', new AuthRequiredError(), t.errSignIn],
    ['a file this account cannot open', new DriveHttpError(404), t.errNoAccess],
    ['a full Drive', new DriveHttpError(403, 'storageQuotaExceeded'), t.errDriveFull],
    ['a Drive rate limit', new DriveHttpError(403, 'userRateLimitExceeded'), t.errBusy],
    ['another Drive failure', new DriveHttpError(500), t.errDrive(500)],
    ['a failed network request', new TypeError('Failed to fetch'), t.errNetwork],
    ['a request that timed out', new DOMException('timed out', 'TimeoutError'), t.errNetwork],
    ['a full group', new GroupFullError(), t.groupFull],
    ['a link to another file of the same group', new GroupFileChangedError(), t.errFileChanged],
    ['a file that is not a group', new NotAGroupFileError(), t.errNotGroup],
    ['a file signed by another owner', new GroupKeyMismatchError('invitation'), t.errKeyMismatch],
    ['a failed signature check', new GroupVerificationError(), t.errVerification],
    ['a group the owner upgraded', new GroupUpgradedError(), t.errGroupUpgraded],
    ['a missing signing key', new SigningKeyMissingError(), t.groupKeyMissing],
    ['a file from a newer app', new SchemaTooNewError('group', 9), t.errUpdateApp],
    ['a damaged file', zodError(), t.errInvalidData],
    ['a Drive answer in an unexpected form', new DriveResponseError(zodError()), t.errDriveResponse],
    ['anything else', new Error('boom'), t.errUnexpected('boom')],
    ['a thrown string', 'boom', t.errUnexpected('boom')],
  ])('explains %s in the reader\'s language', (_name, err, expected) => {
    expect(describeError(err, t)).toBe(expected);
  });
});
