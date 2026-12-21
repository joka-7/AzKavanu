import { z, type GroupFilePort, type GroupRole } from '@kavanu/core';
import { readBoundedJson } from './boundedJson';
import { API, DriveHttpError, UPLOAD, defaultDeps, driveFetch, multipartBody, readDrive, type DriveFetchDeps } from './googleDrive';

/** A Google account the group file is shared with by name. */
export interface PersonWithAccess {
  readonly permissionId: string;
  readonly email: string;
  readonly role: GroupRole;
}

/** Only named accounts at a role the app grants; owners and link access do not match. */
const personSchema = z.object({
  type: z.literal('user'),
  id: z.string(),
  emailAddress: z.string(),
  role: z.enum(['reader', 'writer']),
});
const permissionListSchema = z.object({ permissions: z.array(z.unknown()).optional() });
const folderListSchema = z.object({ files: z.array(z.object({ id: z.string() })) });
const idSchema = z.object({ id: z.string() });
const createdSchema = z.object({ id: z.string(), version: z.string() });
const versionSchema = z.object({ version: z.string() });
const fileStateSchema = z.object({ version: z.string(), trashed: z.boolean().optional() });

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
    const found = readDrive(folderListSchema, await (await this.call(`${API}/files?${q}`)).json());
    if (found.files[0]) return (this.folderId = found.files[0].id);
    const res = await this.call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    return (this.folderId = readDrive(idSchema, await res.json()).id);
  }

  async create(name: string, content: unknown): Promise<{ id: string; version: string }> {
    const meta = { name: `${name}.json`, parents: [await this.folder()], mimeType: 'application/json' };
    const res = await this.call(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, {
      method: 'POST',
      body: multipartBody(meta, content),
    });
    return readDrive(createdSchema, await res.json());
  }

  async version(id: string): Promise<string> {
    const res = await this.call(`${API}/files/${encodeURIComponent(id)}?fields=version,trashed`);
    const body = readDrive(fileStateSchema, await res.json());
    if (body.trashed) throw new DriveHttpError(404);
    return body.version;
  }

  async download(id: string): Promise<unknown> {
    return readBoundedJson(await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`));
  }

  async update(id: string, content: unknown): Promise<{ version: string }> {
    const res = await this.call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=version`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(content),
    });
    return readDrive(versionSchema, await res.json());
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
    const body = readDrive(permissionListSchema, await (await this.call(`${API}/files/${encodeURIComponent(id)}/permissions?${q}`)).json());
    return (body.permissions ?? []).flatMap((entry) => {
      const p = personSchema.safeParse(entry);
      return p.success ? [{ permissionId: p.data.id, email: p.data.emailAddress, role: p.data.role }] : [];
    });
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
