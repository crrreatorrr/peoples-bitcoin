/** src/sim/format.ts must give exactly the en-US toLocaleString text it replaces. */
import { describe, expect, it } from 'vitest';
import { formatTickets } from '../src/sim/ledger';
import { formatNumber } from '../src/sim/format';

const enUS = (n: number, min?: number, max?: number) =>
  min === undefined
    ? n.toLocaleString('en-US')
    : n.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });

describe('formatNumber', () => {
  const fixed = [
    0,
    -0,
    1,
    7,
    12,
    999,
    1000,
    1234,
    12345,
    999_999,
    1_000_000,
    1_234_567_890,
    0.28,
    0.005,
    0.0005,
    0.0625,
    0.125,
    1.0005,
    2.675,
    12345.6789,
    999.9995,
    -1,
    -1234.5,
    -0.0001,
    1e15,
    9_007_199_254_740_991,
    1e-7,
    0.00000096,
    1e21,
    1.2345e22,
    NaN,
    Infinity,
    -Infinity,
  ];

  it('matches en-US with the default options', () => {
    for (const n of fixed) expect(formatNumber(n), String(n)).toBe(enUS(n));
  });

  it('matches en-US with two fixed decimals', () => {
    for (const n of fixed) expect(formatNumber(n, 2, 2), String(n)).toBe(enUS(n, 2, 2));
  });

  it('matches en-US on random amounts', () => {
    let seed = 12345;
    const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
    for (let i = 0; i < 20_000; i++) {
      const scale = 10 ** Math.floor(rand() * 10);
      const n = (rand() - 0.1) * scale;
      const r = Math.round(n * 100) / 100;
      expect(formatNumber(n), String(n)).toBe(enUS(n));
      expect(formatNumber(r, 2, 2), String(r)).toBe(enUS(r, 2, 2));
      const whole = Math.floor(n);
      expect(formatNumber(whole), String(whole)).toBe(enUS(whole));
    }
  });

  it('keeps the Ticket texts', () => {
    expect(formatTickets(1)).toBe('1 Ticket');
    expect(formatTickets(12_345)).toBe('12,345 Tickets');
    expect(formatTickets(0.28)).toBe('0.28 Tickets');
    expect(formatTickets(1234.5)).toBe('1,234.50 Tickets');
    expect(formatTickets(0.999)).toBe('1 Ticket');
    expect(formatTickets(0.001)).toBe('less than 0.01 Tickets');
  });
});
