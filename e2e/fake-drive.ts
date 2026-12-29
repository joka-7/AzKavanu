import type { Page } from '@playwright/test';

/**
 * Signs the page in to a made-up Google Drive kept in the page itself, so the screens behind the sign-in can be
 * opened without an account. Playwright cannot read the bodies the app uploads (they are Blobs), so `fetch` is
 * replaced inside the page. `docs` are the person's synced documents by name; what the app saves lasts until reload.
 */
export async function connectFakeDrive(page: Page, docs: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript((initial) => {
    const scopes = ['https://www.googleapis.com/auth/drive.appdata', 'https://www.googleapis.com/auth/drive.file'];
    localStorage.setItem('kavanu.driveConnected', '1');
    localStorage.setItem('kavanu:google-scopes', JSON.stringify(scopes));
    sessionStorage.setItem('kavanu:google-token', JSON.stringify({ token: 'fake', expiresAt: Date.now() + 3_600_000, granted: scopes }));

    interface FakeFile {
      name: string;
      version: number;
      hidden: boolean;
      content: unknown;
    }
    const files = new Map<string, FakeFile>(Object.entries(initial).map(([name, content], i) => [`doc${i}`, { name: `${name}.json`, version: 1, hidden: true, content }]));
    const described = (id: string, f: FakeFile) => ({ id, name: f.name, version: String(f.version), trashed: false });
    const realFetch = window.fetch.bind(window);

    const answer = async (url: URL, init: RequestInit): Promise<unknown> => {
      const method = (init.method ?? 'GET').toUpperCase();
      const id = /\/files\/([^/?]+)/.exec(url.pathname)?.[1];
      if (url.pathname.endsWith('/about')) return { user: { permissionId: 'me', emailAddress: 'me@example.com' } };
      if (url.pathname.includes('/permissions')) return { id: 'permission', permissions: [] };
      if (!id && method === 'GET') return { files: [...files].filter(([, f]) => f.hidden === (url.searchParams.get('spaces') === 'appDataFolder')).map(([key, f]) => described(key, f)) };
      if (!id) {
        const key = `file${files.size}`;
        // Only the folder of shared files is made without a body of its own.
        if (!(init.body instanceof FormData)) return { id: 'folder' };
        const form = init.body;
        const part = async (name: string): Promise<unknown> => {
          const value = form.get(name);
          return JSON.parse(value instanceof Blob ? await value.text() : String(value)) as unknown;
        };
        const meta = (await part('metadata')) as { name: string; parents: string[] };
        const file = { name: meta.name, version: 1, hidden: meta.parents[0] === 'appDataFolder', content: await part('file') };
        files.set(key, file);
        return described(key, file);
      }
      const file = files.get(id);
      if (!file) return null;
      if (method === 'PATCH') {
        file.content = JSON.parse(String(init.body)) as unknown;
        file.version++;
      }
      return url.searchParams.get('alt') === 'media' ? file.content : described(id, file);
    };

    window.fetch = async (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.hostname !== 'www.googleapis.com') return realFetch(input, init);
      const body = await answer(url, init);
      return new Response(JSON.stringify(body), { status: body === null ? 404 : 200, headers: { 'content-type': 'application/json' } });
    };
  }, docs);
}
