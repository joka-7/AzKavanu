import type { Browser, Page } from '@playwright/test';

/** A made-up Google Drive that several made-up people share, with Google's rules for the drive.file permission. */
interface DriveFile { name: string; owner: string; hidden: boolean; version: number; content: unknown; link: string | null; users: Record<string, string>; granted: Set<string> }
interface Req { method: string; url: string; meta: { name: string; parents?: string[]; mimeType?: string } | null; content: unknown }

export class SharedDrive {
  files = new Map<string, DriveFile>();
  log: string[] = [];
  delay = 0;
  private n = 0;
  seed(owner: string, name: string, content: unknown): void {
    this.files.set(this.id(), { name: `${name}.json`, owner, hidden: true, version: 1, content, link: null, users: {}, granted: new Set([owner]) });
  }
  private id(): string { return `file_${String(++this.n).padStart(12, '0')}`; }
  /** What the Picker would list for this account: only files that were shared with it, by name or by link. */
  listed(id: string, who: string): boolean {
    const f = this.files.get(id);
    return !!f && !f.hidden && (f.owner === who || f.link !== null || who in f.users);
  }
  grant(id: string, who: string): void { this.files.get(id)?.granted.add(who); }
  async handle(who: string, r: Req): Promise<{ status: number; body?: unknown }> {
    if (this.delay) await new Promise((x) => setTimeout(x, this.delay));
    const url = new URL(r.url);
    const id = /\/files\/([^/?]+)/.exec(url.pathname)?.[1];
    if (url.pathname.endsWith('/about')) return { status: 200, body: { user: { permissionId: `perm-${who}`, emailAddress: who } } };
    const desc = (key: string, f: DriveFile) => ({ id: key, name: f.name, version: String(f.version), trashed: false });
    if (!id && r.method === 'GET') {
      const hidden = url.searchParams.get('spaces') === 'appDataFolder';
      return { status: 200, body: { files: hidden ? [...this.files].filter(([, f]) => f.hidden && f.owner === who).map(([k, f]) => desc(k, f)) : [] } };
    }
    if (!id) {
      if (!r.meta) return { status: 200, body: { id: 'folder_0000001' } };
      const key = this.id();
      const f: DriveFile = { name: r.meta.name, owner: who, hidden: r.meta.parents?.[0] === 'appDataFolder', version: 1, content: r.content, link: null, users: {}, granted: new Set([who]) };
      this.files.set(key, f);
      if (!f.hidden) this.log.push(`${who} created "${f.name}"`);
      return { status: 200, body: desc(key, f) };
    }
    const f = this.files.get(id);
    const may = f && f.granted.has(who) && (f.owner === who || (this.listed(id, who) && !f.hidden));
    if (!f || !may) { this.log.push(`${who} ${r.method} file -> 404`); return { status: 404, body: { error: { errors: [{ reason: 'notFound' }] } } }; }
    if (url.pathname.includes('/permissions')) {
      if (r.method === 'GET') return { status: 200, body: { permissions: Object.entries(f.users).map(([emailAddress, role]) => ({ id: `perm-${emailAddress}`, type: 'user', role, emailAddress })) } };
      if (r.method === 'DELETE') { if (url.pathname.endsWith('anyoneWithLink')) f.link = null; return { status: 204 }; }
      const p = r.content as { type: string; role: string; emailAddress?: string };
      this.log.push(`${who} shared "${f.name}": ${p.type} ${p.emailAddress ?? ''} ${p.role}`);
      if (p.type === 'anyone') f.link = p.role; else f.users[p.emailAddress!] = p.role;
      return { status: 200, body: { id: 'permission' } };
    }
    if (r.method === 'PATCH') {
      const writer = f.owner === who || f.link === 'writer' || f.users[who] === 'writer';
      if (!writer) return { status: 403, body: { error: { errors: [{ reason: 'insufficientFilePermissions' }] } } };
      f.content = r.content; f.version++;
    }
    if (r.method === 'DELETE') { this.files.delete(id); return { status: 204 }; }
    return { status: 200, body: url.searchParams.get('alt') === 'media' ? f.content : desc(id, f) };
  }
}

export interface PersonOptions { connected?: boolean; google?: 'ok' | 'popup_failed_to_open' | 'popup_closed'; expired?: boolean; height?: number; width?: number; lang?: string; dark?: boolean; large?: boolean }

/** One person's phone: their own browser, signed in (or not) to their own made-up account. */
export async function person(browser: Browser, drive: SharedDrive, email: string, o: PersonOptions = {}): Promise<Page> {
  const { connected = true, google = 'ok', expired = false, height = 844, width = 390, lang = 'he-IL', dark = false, large = false } = o;
  if (large) drive.seed(email, 'settings', { schemaVersion: 1, records: { textSize: { value: 'larger', hlc: hlc(1) } } });
  const ctx = await browser.newContext({ baseURL: 'http://localhost:4173', viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: lang, timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.exposeFunction('__drive', (r: Req) => drive.handle(email, r));
  await ctx.exposeFunction('__listed', (id: string) => drive.listed(id, email));
  await ctx.exposeFunction('__grant', (id: string) => drive.grant(id, email));
  await ctx.route('https://apis.google.com/js/api.js', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    window.gapi = { load: (n, cb) => cb() };
    window.google = Object.assign(window.google || {}, { picker: (() => {
      class DocsView { setFileIds(i){ this.id = i; return this; } setMode(){ return this; } }
      class PickerBuilder {
        addView(v){ this.v = v; return this; } setOAuthToken(){ return this; } setDeveloperKey(){ return this; } setAppId(){ return this; }
        setCallback(cb){ this.cb = cb; return this; }
        build(){ return { setVisible: async () => {
          const ok = await window.__listed(this.v.id);
          const d = document.createElement('div'); d.id = 'test-picker'; d.dataset.files = ok ? '1' : '0';
          d.style.cssText = 'position:fixed;inset:80px 16px auto;z-index:9999;background:#fff;color:#222;border:2px dashed #888;padding:24px;text-align:center';
          d.innerHTML = '<p>[חלון של Google, דמה לבדיקה]</p>' + (ok ? '<button id="pick">הקובץ של הקבוצה</button>' : '<p>אין קבצים</p>') + '<p><button id="close-picker">סגירה</button></p>';
          document.body.append(d);
          d.querySelector('#pick')?.addEventListener('click', async () => { await window.__grant(this.v.id); d.remove(); this.cb({ action: 'picked' }); });
          d.querySelector('#close-picker').addEventListener('click', () => { d.remove(); this.cb({ action: 'cancel' }); });
        } }; }
      }
      return { DocsView, PickerBuilder, DocsViewMode: { LIST: 'list' }, Action: { PICKED: 'picked', CANCEL: 'cancel' } };
    })() });` }));
  await ctx.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    window.google = Object.assign(window.google || {}, { accounts: { oauth2: {
      initTokenClient: (cfg) => ({ requestAccessToken: () => { window.__googleWindows = (window.__googleWindows || 0) + 1; setTimeout(() => ${JSON.stringify(google)} === 'ok' ? cfg.callback({ access_token: 'fake', expires_in: 3600, scope: cfg.scope }) : cfg.error_callback({ type: ${JSON.stringify(google)} }), 300); } }),
      revoke: (t, done) => done && done() } } });` }));
  await ctx.addInitScript(({ connected, expired }) => {
    const scopes = ['https://www.googleapis.com/auth/drive.appdata', 'https://www.googleapis.com/auth/drive.file'];
    for (const k of ['azk.tourSeen', 'azk.installDismissed']) localStorage.setItem(k, '1');
    localStorage.setItem('azk.backupAskedAt', String(Date.now()));
    if (connected) {
      localStorage.setItem('kavanu.driveConnected', '1');
      localStorage.setItem('kavanu:google-scopes', JSON.stringify(scopes));
      if (!expired) sessionStorage.setItem('kavanu:google-token', JSON.stringify({ token: 'fake', expiresAt: Date.now() + 3_600_000, granted: scopes }));
    }
    const real = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.hostname !== 'www.googleapis.com') return real(input, init);
      let meta = null, content = null;
      const read = async (v: unknown) => JSON.parse(v instanceof Blob ? await v.text() : String(v));
      if (init.body instanceof FormData) { meta = await read(init.body.get('metadata')); content = await read(init.body.get('file')); }
      else if (typeof init.body === 'string') content = JSON.parse(init.body);
      const r = await (window as unknown as { __drive: (x: unknown) => Promise<{ status: number; body?: unknown }> }).__drive({ method: (init.method ?? 'GET').toUpperCase(), url: url.href, meta, content });
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    };
  }, { connected, expired });
  return ctx.newPage();
}

const hlc = (n: number) => `${String(n).padStart(15, '0')}-00000-seed`;
export function seedOwner(drive: SharedDrive, email: string): void {
  drive.seed(email, 'tracks', { schemaVersion: 2, records: { daf: { id: 'daf', title: 'דף יומי', color: '#3f4eb5', schedule: { kind: 'fixedCycle', cycle: 'dafYomi' }, link: { provider: 'builtin' }, reminders: [], archived: false, deleted: false, hlc: hlc(1) } } });
  const records: Record<string, unknown> = {};
  for (let d = 18; d <= 31; d++) if (d !== 26) records[`daf|2026-12-${d}`] = { done: true, hlc: hlc(d) };
  drive.seed(email, 'progress-2026', { schemaVersion: 1, records });
}
