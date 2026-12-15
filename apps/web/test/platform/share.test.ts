import { describe, expect, it } from 'vitest';
import { parseInvitePhone, parseInvitePhones, whatsappGroupLink } from '../../src/platform/share';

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

describe('parseInvitePhone', () => {
  it.each([
    { name: 'an international number', typed: '+972 50-123-4567', expected: { sms: '+972501234567', whatsapp: '972501234567' } },
    { name: 'an Israeli local number', typed: '050-123-4567', expected: { sms: '+972501234567', whatsapp: '972501234567' } },
    { name: 'a number from abroad with 00', typed: '0044 20 7946 0958', expected: { sms: '+442079460958', whatsapp: '442079460958' } },
    { name: 'a number from abroad with plus', typed: '+1 (212) 555-0100', expected: { sms: '+12125550100', whatsapp: '12125550100' } },
    { name: 'an empty field', typed: '', expected: null },
    { name: 'too few digits', typed: '050123', expected: null },
    { name: 'letters', typed: '+972abc', expected: null },
    { name: 'no leading zero or plus', typed: '501234567', expected: null },
  ])('reads $name', ({ typed, expected }) => {
    expect(parseInvitePhone(typed)).toEqual(expected);
  });
});

describe('parseInvitePhones', () => {
  const eli = { sms: '+972501234567', whatsapp: '972501234567' };
  const noa = { sms: '+972521112222', whatsapp: '972521112222' };
  it.each([
    { name: 'numbers on separate lines', typed: '050-123-4567\n052-111-2222', expected: { valid: [eli, noa], invalid: [] } },
    { name: 'numbers separated by commas and semicolons', typed: '050-123-4567, 052-111-2222; ', expected: { valid: [eli, noa], invalid: [] } },
    { name: 'the same number twice', typed: '050-123-4567\n+972 50 123 4567', expected: { valid: [eli], invalid: [] } },
    { name: 'a number nobody can read among good ones', typed: '050-123-4567\n050123', expected: { valid: [eli], invalid: ['050123'] } },
    { name: 'an empty field', typed: '  \n ', expected: { valid: [], invalid: [] } },
  ])('reads $name', ({ typed, expected }) => {
    expect(parseInvitePhones(typed)).toEqual(expected);
  });
});
