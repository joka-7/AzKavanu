import { describe, expect, it } from 'vitest';
import { parseJoinHash } from '../src/joinLink';

const KEY = 'A'.repeat(87);

describe('parseJoinHash', () => {
  it.each([
    ['an unsigned invitation', '#join=abcdefghij12', { fileId: 'abcdefghij12' }],
    ['a signed invitation', `#join=abcdefghij12&key=${KEY}`, { fileId: 'abcdefghij12', ownerKey: KEY }],
    ['no hash', '', null],
    ['a file id that is too short', '#join=abc', null],
    ['a key of the wrong length', `#join=abcdefghij12&key=${KEY}A`, null],
    ['characters outside a Drive id', '#join=abcdefghij12<script>', null],
  ])('reads %s', (_name, hash, expected) => {
    expect(parseJoinHash(hash)).toEqual(expected);
  });
});
