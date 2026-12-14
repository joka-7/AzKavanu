import { describe, expect, it } from 'vitest';
import { whatsappGroupLink } from '../../src/platform/share';

describe('whatsappGroupLink', () => {
  it.each([
    { name: 'a bare invite link', text: 'https://chat.whatsapp.com/ABCdef123456789012', expected: 'https://chat.whatsapp.com/ABCdef123456789012' },
    { name: 'a link inside a sentence', text: 'Chat here: https://chat.whatsapp.com/ABCdef123456789012 see you', expected: 'https://chat.whatsapp.com/ABCdef123456789012' },
    { name: 'the first of two links', text: 'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAA https://chat.whatsapp.com/BBBBBBBBBBBBBBBBBB', expected: 'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAA' },
    { name: 'plain text', text: 'Bring Bava Metzia', expected: null },
    { name: 'a look-alike host', text: 'https://chat.whatsapp.com.evil.example/ABCdef123456789012', expected: null },
    { name: 'a look-alike prefix', text: 'https://evilchat.whatsapp.com/ABCdef123456789012', expected: null },
    { name: 'an insecure link', text: 'http://chat.whatsapp.com/ABCdef123456789012', expected: null },
    { name: 'a code that is too short', text: 'https://chat.whatsapp.com/abc', expected: null },
    { name: 'a link with a user-info trick', text: 'https://chat.whatsapp.com@evil.example/ABCdef123456789012', expected: null },
  ])('finds $name', ({ text, expected }) => {
    expect(whatsappGroupLink(text)).toBe(expected);
  });
});
