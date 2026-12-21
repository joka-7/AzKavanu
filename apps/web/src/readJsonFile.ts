/** A real backup or path file is far smaller; a bigger one is refused before it is read into memory. */
export const MAX_IMPORT_BYTES = 5_000_000;

export class ImportFileTooLargeError extends Error {
  constructor(bytes: number) {
    super(`Import file is ${bytes} bytes; the limit is ${MAX_IMPORT_BYTES}`);
  }
}

/** Reads a chosen file as JSON, refusing one over {@link MAX_IMPORT_BYTES}. Content is still untrusted: the caller validates it. */
export async function readJsonFile(file: File): Promise<unknown> {
  if (file.size > MAX_IMPORT_BYTES) throw new ImportFileTooLargeError(file.size);
  return JSON.parse(await file.text());
}
