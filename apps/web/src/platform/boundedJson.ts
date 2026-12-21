/** Drive files this app writes are far below this; anything bigger is not ours and is not read into memory. */
export const MAX_DOWNLOAD_BYTES = 5_000_000;

export class DownloadTooLargeError extends Error {
  constructor() {
    super(`A downloaded file is larger than ${MAX_DOWNLOAD_BYTES} bytes`);
  }
}

/** Parses a response body as JSON, stopping as soon as it passes {@link MAX_DOWNLOAD_BYTES}. */
export async function readBoundedJson(res: Response): Promise<unknown> {
  const declared = Number(res.headers.get('content-length'));
  if (declared > MAX_DOWNLOAD_BYTES) throw new DownloadTooLargeError();
  if (!res.body) return JSON.parse(await res.text());
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_DOWNLOAD_BYTES) {
      await reader.cancel();
      throw new DownloadTooLargeError();
    }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}
