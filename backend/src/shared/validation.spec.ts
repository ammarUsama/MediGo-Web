import { readBody, readId, readRating, readText } from './validation.js';

describe('Validation', () => {
  it('trims text', () => expect(readText(' Ahmed ', 150)).toBe('Ahmed'));
  it('rejects empty text', () => expect(() => readText(' ', 150)).toThrow());
  it('rejects long text', () => expect(() => readText('abc', 2)).toThrow());
  it('accepts a valid ID', () => expect(readId(1)).toBe(1));
  it.each([0, -1, 1.5, '1', 2147483648])('rejects ID %s', value => expect(() => readId(value)).toThrow());
  it.each([0, 6, 2.5, '5'])('rejects rating %s', value => expect(() => readRating(value)).toThrow());
  it('accepts five stars', () => expect(readRating(5)).toBe(5));
  it('rejects unknown fields', () => expect(() => readBody({ extra: 1 }, ['name'])).toThrow());
});
