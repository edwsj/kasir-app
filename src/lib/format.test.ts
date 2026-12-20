import { expect, it } from 'vitest';
import { formatRupiah } from './format';

it.each([
  [0, 'Rp 0'],
  [500, 'Rp 500'],
  [25000, 'Rp 25.000'],
  [1234567, 'Rp 1.234.567'],
  [-5000, '-Rp 5.000'],
])('formatRupiah(%i) = %s', (amount, text) => {
  expect(formatRupiah(amount)).toBe(text);
});
