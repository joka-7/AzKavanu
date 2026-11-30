import type { GroupFilePort, GroupRole } from '@kavanu/core';
import { API, DriveHttpError, UPLOAD, defaultDeps, driveFetch, multipartBody, type DriveFetchDeps } from './googleDrive';

/** A Google account the group file is shared with by name. */
export interface PersonWithAccess {
  readonly permissionId: string;
  readonly email: string;
  readonly role: GroupRole;
}

interface DrivePermission {
  id?: unknown;
  type?: unknown;
  role?: unknown;
  emailAddress?: unknown;
}

/** Drive's answer is outside input: keep only well-formed, named, non-owner entries. */
function toPerson(p: DrivePermission): PersonWithAccess | null {
  if (p.type !== 'user' || typeof p.id !== 'string' || typeof p.emailAddress !== 'string') return null;
  if (p.role !== 'reader' && p.role !== 'writer') return null;
  return { permissionId: p.id, email: p.emailAddress, role: p.role };
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FOLDER_NAME = 'Kavanu';

/**
 * Shared group files. These live in a visible `Kavanu` folder in the owner's
 * Drive because files in the hidden app-data folder cannot be shared.
 */
export class GoogleGroupFiles implements GroupFilePort {
  private folderId: string | null = null;

  constructor(
    private readonly getToken: () => Promise<string>,
    private readonly deps: DriveFetchDeps = defaultDeps,
  ) {}

  private call(url: string, init: RequestInit = {}): Promise<Response> {
    return driveFetch(this.getToken, url, init, this.deps);
  }

  private async folder(): Promise<string> {
    if (this.folderId) return this.folderId;
    const q = new URLSearchParams({
      q: `name = '${FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and 'root' in parents and trashed = false`,
      fields: 'files(id)',
    });
    const found = (await (await this.call(`${API}/files?${q}`)).json()) as { files: { id: string }[] };
    if (found.files[0]) return (this.folderId = found.files[0].id);
    const res = await this.call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    return (this.folderId = ((await res.json()) as { id: string }).id);
  }

  async create(name: string, content: unknown): Promise<{ id: string; version: string }> {
    const meta = { name: `${name}.json`, parents: [await this.folder()], mimeType: 'application/json' };
    const res = await this.call(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, {
      method: 'POST',
      body: multipartBody(meta, content),
    });
    return (await res.json()) as { id: string; version: string };
  }

  async version(id: string): Promise<string> {
    const res = await this.call(`${API}/files/${encodeURIComponent(id)}?fields=version,trashed`);
    const body = (await res.json()) as { version: string; trashed?: boolean };
    if (body.trashed) throw new DriveHttpError(404);
    return body.version;
  }

  async download(id: string): Promise<unknown> {
    return (await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).json();
  }

  async update(id: string, content: unknown): Promise<{ version: string }> {
    const res = await this.call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=version`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(content),
    });
    return (await res.json()) as { version: string };
  }

  /** Grant one named Google account access at `role`. Drive emails them the invitation with `message`. */
  async share(id: string, email: string, role: GroupRole, message: string): Promise<void> {
    const q = new URLSearchParams({ sendNotificationEmail: 'true', emailMessage: message, fields: 'id' });
    await this.call(`${API}/files/${encodeURIComponent(id)}/permissions?${q}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'user', role, emailAddress: email }),
    });
  }

  /** Let anyone with the file's link open it at `role`; `null` removes that, leaving only named accounts. */
  async setLinkAccess(id: string, role: GroupRole | null): Promise<void> {
    const file = encodeURIComponent(id);
    if (role === null) {
      // Drive gives the "anyone with the link" permission this fixed id.
      await this.call(`${API}/files/${file}/permissions/anyoneWithLink`, { method: 'DELETE' });
      return;
    }
    await this.call(`${API}/files/${file}/permissions?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'anyone', role, allowFileDiscovery: false }),
    });
  }

  /** The named accounts the file is shared with, besides its owner. */
  async peopleWithAccess(id: string): Promise<PersonWithAccess[]> {
    const q = new URLSearchParams({ fields: 'permissions(id,type,role,emailAddress)' });
    const body = (await (await this.call(`${API}/files/${encodeURIComponent(id)}/permissions?${q}`)).json()) as { permissions?: DrivePermission[] };
    return (body.permissions ?? []).map(toPerson).filter((p): p is PersonWithAccess => p !== null);
  }

  /** Remove a permission; a member uses this with their own id to withdraw from the file. */
  async unshare(id: string, permissionId: string): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(id)}/permissions/${encodeURIComponent(permissionId)}`, {
      method: 'DELETE',
    });
  }

  /** To the owner's Drive trash, not gone for good: a mistaken delete can be undone there for 30 days. */
  async remove(id: string): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }
}
