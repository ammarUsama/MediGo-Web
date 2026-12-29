import { readNumber } from './validation.js';
describe('Doctor numeric fields', () => {
  it('accepts zero and decimal prices', () => { expect(readNumber(0, 0, 100000)).toBe(0); expect(readNumber(25.5, 0, 100000)).toBe(25.5); });
  it('accepts numeric query strings', () => { expect(readNumber('25.5', 0, 100000, true)).toBe(25.5); });
  it('rejects invalid numbers', () => { for (const x of [null, '', -1, Infinity, NaN, '12']) expect(() => readNumber(x, 0, 100000)).toThrow(); });
  it('rejects fractional waiting times', () => { expect(() => readNumber(2.5, 0, 1440, false, true)).toThrow(); });
});
