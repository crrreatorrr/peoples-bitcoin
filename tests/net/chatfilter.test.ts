/**
 * The chat filter (NET-11, NET-17): ordinary sentences pass; listed slurs, addresses and wallets
 * don't, however they are dressed up. Bad words come from the list itself (or are built from it).
 */
import { describe, expect, it } from 'vitest';
import lists from '../../src/data/chatfilter.json';
import { checkText, cleanText, reservedName } from '../../src/server/chatfilter';

const verdict = (text: string) => {
  const v = checkText(text);
  return v.ok ? 'ok' : v.reason;
};
const word = (start: string) => lists.slurs.find((s) => s.startsWith(start))!;

describe('NET-11: ordinary sentences pass', () => {
  it.each([
    'Ok. To the bank',
    'I won. Me too',
    'Got it. Fun fight',
    'Ready. Link up at the gate',
    'Nice. Online now',
    'Close one. gg',
    'Nice fight. Co-op next?',
    'wait...to the bank first',
    'wait… me too',
    'ok . to the bank',
    'connect the dot to the line',
    'I need 3.5 more. Net worth is low',
    'lets go okay',
    'Go ok?',
    'go ok!',
    'no go, ok',
    'chin kick',
    'I have 900k xp',
    'I have 900 k hash, 1,900k soon',
    'my secret ardent fan',
    'jelly bean error',
    'wet background',
    'is she male or female',
    'the raccoon went to Niger',
    'A B C, 1 2 3!!!',
    'It is 5 a.m. here, or 6 p.m. there',
    'ha'.repeat(18),
    'HAha'.repeat(9),
    'a'.repeat(40),
    'привет, как дела',
    'Γειά σου φίλε',
    '你好。你好吗',
    'gg 👍🏽 ❤️',
    "It's $BITCOIN! It's Tickets!",
    // No space after the full stop, and version numbers.
    'come on.live a little',
    'come on.click it already',
    'hold them.exchange later',
    'v1.0.app',
    'is v1.0.app out yet?',
  ])('%s', (text) => {
    expect(verdict(text)).toBe('ok');
  });
});

describe('listed slurs stay blocked', () => {
  it.each(lists.slurs)('entry %#', (slur) => {
    const cut = Math.ceil(slur.length / 2);
    const forms = [
      slur,
      slur.toUpperCase() + '!',
      `you ${slur}s`,
      `x${slur}x`,
      slur.split('').join(' '),
      `hey ${slur.split('').join('.')} hey`,
      slur.split('').join('\u200b'),
      slur.replace(/[aeiou]/, (v) => v.repeat(4)),
      slur.replace('e', '3').replace('i', '1').replace('a', '4').replace('o', '0'),
    ];
    // "go ok" is an ordinary phrase, so that one split is let through.
    if (slur !== word('goo')) forms.push(`${slur.slice(0, cut)} ${slur.slice(cut)}!`);
    for (const form of forms) expect(verdict(form), form).toBe('slur');
  });

  it('phrases written with their spaces, and whole-word entries', () => {
    expect(verdict('gas the jews')).toBe('slur');
    expect(verdict(`${word('heil').slice(0, 4)} ${word('heil').slice(4)}!!`)).toBe('slur');
    for (const w of lists.words.filter((x) => !/\d/.test(x)))
      expect(verdict(`a ${w}!`), w).toBe('slur');
  });

  it('an innocent phrase does not cover for a slur beside it', () => {
    expect(verdict(`go ok ${word('ret')}`)).toBe('slur');
    expect(verdict(`${word('chi').slice(0, 3)} ${word('chi').slice(3)} go ok`)).toBe('slur');
  });

  it('NET-17: with look-alike letters, styled letters or invisible characters', () => {
    const r = word('ret');
    for (const form of [
      r.replace('e', 'е'), // Cyrillic
      r.replace('a', 'α'), // Greek
      r.replace('t', '\u00ad\u2060t'),
      [...r].map((c) => String.fromCodePoint(c.charCodeAt(0) + 0xfee0)).join(''), // full width
      [...r].map((c) => String.fromCodePoint(c.charCodeAt(0) - 97 + 0x1d41a)).join(''), // bold
      r.replace('e', 'é'),
    ])
      expect(verdict(form), form).toBe('slur');
  });
});

describe('addresses and wallets stay blocked', () => {
  it.each([
    'visit site1.com',
    'example. com',
    'example .com',
    'example . com',
    'example (dot) com',
    'example[dot]gg',
    'example dot com',
    'HTTPS://example',
    'www.example',
    'example.to',
    'join discord gg/abc',
    'discord . gg/abc',
    'mail me@example.net',
    // NET-17
    't.me/example',
    'example.ai',
    'example.shop',
    'example.dev',
    'example\u200b.com',
    'example.\u200bcom',
    'example.cоm', // Cyrillic o
    'example．com',
    'example。com',
    'example.zone/join',
    // Links that look like the two exceptions above
    'example.live',
    'watch example.live tonight',
    'join us.live now',
    'come on.live',
    'come on.live/abc now',
    'come on.com now',
    'come on.app now',
    'example-1.0.app',
    'v1.0.app/get',
    'v1.0.com.app',
    'example.app',
    'come on.live a little at example.live',
  ])('%s', (text) => {
    expect(verdict(text)).toBe('link');
  });

  it.each([
    '0x' + 'a1b2'.repeat(10),
    'bc1' + 'q0p9'.repeat(8),
    '1A2b3C4d5E6f7G8h9J1k2L3m4N5p',
    '7xKq'.repeat(9),
    'send to ' + 'ha'.repeat(18) + ' or ' + '7xKq'.repeat(9),
  ])('wallet %s', (text) => {
    expect(verdict(text)).toBe('wallet');
  });
});

describe('NET-17: cleanText', () => {
  it('drops invisible and direction characters, and messages made only of them', () => {
    expect(cleanText('a\u202eb\u200bc\u2066d', 80)).toBe('abcd');
    expect(cleanText('\u200b\u2800\u3164\ufe0f \u200d\u{e0041}', 80)).toBe('');
    expect(cleanText(' a\u0000\u0085\n b ', 80)).toBe('a b');
  });

  it('keeps an emoji whole, with its joiners and style', () => {
    const family = '👨\u200d👩\u200d👧';
    expect(cleanText(`${family} ❤\ufe0f 👍🏽`, 80)).toBe(`${family} ❤\ufe0f 👍🏽`);
  });

  it('never cuts a character in half', () => {
    expect(cleanText('a'.repeat(79) + '👍', 80)).toBe('a'.repeat(79));
    expect(cleanText('a'.repeat(78) + '👍', 80)).toBe('a'.repeat(78) + '👍');
    expect(cleanText('a'.repeat(100), 80)).toHaveLength(80);
    expect(cleanText('a\ud83d', 80)).toBe('a');
  });

  it('is quick on the worst 80 characters', () => {
    const t = Date.now();
    for (const c of ['n i ', 'g', 'go ', 'a.', '1', 'n'])
      for (let i = 0; i < 100; i++) checkText(c.repeat(80).slice(0, 80));
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe('names', () => {
  it('still refuses reserved and blocked names, and takes plain ones', () => {
    for (const n of ['Obama', '0bama', 'Mod', 'Admin', word('ret')])
      expect(reservedName(n), n).toBe(true);
    for (const n of ['Alice', 'Go ok', 'Modest', 'Bob 900k'])
      expect(reservedName(n), n).toBe(false);
  });
});
