export interface JoinLink {
  readonly fileId: string;
  /** For a signed group: the owner's public key, so the joiner can check the file is theirs. */
  readonly ownerKey?: string;
}

/** Invitation links look like `…/#join=<driveFileId>`, plus `&key=<owner's public key>` for a signed group. */
export function parseJoinHash(hash: string): JoinLink | null {
  const m = /^#join=([A-Za-z0-9_-]{10,200})(?:&key=([A-Za-z0-9_-]{87}))?$/.exec(hash);
  const fileId = m?.[1];
  if (!fileId) return null;
  return m[2] ? { fileId, ownerKey: m[2] } : { fileId };
}
