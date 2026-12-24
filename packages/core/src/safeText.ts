/** Control characters and the bidi overrides: text from outside is shown and shared, and these would reorder or break it. */
const UNSAFE_CHARACTER = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

export function hasUnsafeCharacter(text: string): boolean {
  return UNSAFE_CHARACTER.test(text);
}

/** `text` with each unsafe character turned into a space, for text whose other content is worth keeping. */
export function withoutUnsafeCharacters(text: string): string {
  return text.replace(new RegExp(UNSAFE_CHARACTER, 'gu'), ' ');
}
