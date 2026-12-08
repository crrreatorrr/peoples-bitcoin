/**
 * Locale-free number text for the sim and the server host.
 *
 * The world sim also runs inside Nakama's goja runtime, which has no `Intl`
 * and maps `Number.prototype.toLocaleString(arg)` to `toString(radix)`, so
 * `n.toLocaleString('en-US')` throws a RangeError there. `formatNumber` gives
 * the same text as en-US `toLocaleString` using only `String(n)` and string
 * work. ESLint bans the locale APIs in src/sim, src/server, src/net and src/config.
 */

/** Puts a comma between each group of three digits: "1234567" → "1,234,567". */
function groupDigits(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return out;
}

/** Whole and fraction digits of a finite, non-negative number, from its shortest decimal form. */
function decimalParts(abs: number): { whole: string; fraction: string } {
  const text = String(abs);
  const e = text.indexOf('e');
  const mantissa = e < 0 ? text : text.slice(0, e);
  const exponent = e < 0 ? 0 : Number(text.slice(e + 1));
  const dot = mantissa.indexOf('.');
  const digits = dot < 0 ? mantissa : mantissa.slice(0, dot) + mantissa.slice(dot + 1);
  const point = (dot < 0 ? mantissa.length : dot) + exponent;
  if (point <= 0) return { whole: '0', fraction: '0'.repeat(-point) + digits };
  if (point >= digits.length)
    return { whole: digits + '0'.repeat(point - digits.length), fraction: '' };
  return { whole: digits.slice(0, point), fraction: digits.slice(point) };
}

/** Adds one to a string of decimal digits: "199" → "200", "99" → "100". */
function incrementDigits(digits: string): string {
  let out = '';
  let carry = true;
  for (let i = digits.length - 1; i >= 0; i--) {
    const d: number = digits.charCodeAt(i) - 48 + (carry ? 1 : 0);
    carry = d === 10;
    out = String(carry ? 0 : d) + out;
  }
  return carry ? `1${out}` : out;
}

/**
 * Same text as `n.toLocaleString('en-US', { minimumFractionDigits: min,
 * maximumFractionDigits: max })`; the defaults match `n.toLocaleString('en-US')`
 * ("1,234", "0.28", "1,234.568"). Like Intl, it rounds the shortest decimal form
 * of `n` half away from zero (so 1.0005 → "1.001" and 2.675 → "2.68" at two places).
 */
export function formatNumber(n: number, minFractionDigits = 0, maxFractionDigits = 3): string {
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '-∞';
  const max = Math.max(minFractionDigits, maxFractionDigits);
  const negative = n < 0 || Object.is(n, -0);
  let { whole, fraction } = decimalParts(Math.abs(n));
  if (fraction.length > max) {
    const roundUp = fraction.charCodeAt(max) >= 53; // '5'
    const kept = whole + fraction.slice(0, max);
    const rounded = roundUp ? incrementDigits(kept) : kept;
    whole = rounded.slice(0, rounded.length - max) || '0';
    fraction = rounded.slice(rounded.length - max);
  }
  while (fraction.length < minFractionDigits) fraction += '0';
  while (fraction.length > minFractionDigits && fraction.endsWith('0')) {
    fraction = fraction.slice(0, -1);
  }
  return `${negative ? '-' : ''}${groupDigits(whole)}${fraction ? `.${fraction}` : ''}`;
}
