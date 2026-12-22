/**
 * Chat safety (DESIGN.md §0): slurs are always blocked, and so are links and
 * wallet-shaped strings (rule 1: no real-money trading, and nobody can use the
 * avatar to point off-site). Profanity is only masked, on the client.
 * Pure: runs in Nakama's JS runtime.
 */
import lists from '../data/chatfilter.json';

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '|': 'i',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  $: 's',
  '7': 't',
  '+': 't',
  '8': 'b',
  '9': 'g',
  '6': 'g',
};

/** Cyrillic, Greek and small-capital letters that pass for Latin ones: "аbс" reads as "abc". */
const LOOKALIKES: Record<string, string> = {};
for (const [latin, others] of [
  ['a', 'аαɑᴀ'],
  ['b', 'вьβʙ'],
  ['c', 'сϲᴄ'],
  ['d', 'ԁđᴅ'],
  ['e', 'еєεᴇ'],
  ['g', 'ɡɢ'],
  ['h', 'һнʜ'],
  ['i', 'іιıɪӏ'],
  ['j', 'јᴊ'],
  ['k', 'кκᴋ'],
  ['l', 'łʟ'],
  ['m', 'мᴍ'],
  ['n', 'пηɴ'],
  ['o', 'оοøᴏ'],
  ['p', 'рρᴘ'],
  ['q', 'ԛ'],
  ['r', 'гʀ'],
  ['s', 'ѕσ'],
  ['t', 'тτᴛ'],
  ['u', 'υᴜ'],
  ['v', 'νᴠ'],
  ['w', 'ԝωᴡ'],
  ['x', 'хχ'],
  ['y', 'уγʏ'],
])
  for (const ch of others) LOOKALIKES[ch] = latin;

/** Characters that take no space or turn the text around: they only serve to hide or garble it. */
const INVISIBLE =
  '\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u200b-\\u200f\\u202a-\\u202e' +
  '\\u2060-\\u206f\\u2800\\u3164\\ufe00-\\ufe0f\\ufeff\\uffa0\\ufff0-\\ufffb';
// eslint-disable-next-line no-misleading-character-class -- each one is meant on its own
const INVISIBLE_RE = new RegExp(`[${INVISIBLE}]|\\udb40[\\udc00-\\udfff]`, 'g');

/**
 * The text as it reads, for matching: nothing invisible, styled and full-width letters made plain,
 * lower case, and look-alikes turned Latin. Look-alikes only change beside a Latin letter or
 * alone, so real Russian or Greek words are left as they are.
 */
function plain(text: string): string {
  const visible = text.replace(INVISIBLE_RE, '');
  const compat =
    typeof visible.normalize === 'function'
      ? visible.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      : visible;
  return compat
    .toLowerCase()
    .replace(/[。｡]/g, '.')
    .split(/(\s+)/)
    .map((chunk) => {
      if (chunk.length > 1 && !/[a-z]/.test(chunk)) return chunk;
      let out = '';
      for (const ch of chunk) out += LOOKALIKES[ch] ?? ch;
      return out;
    })
    .join('');
}

/** Folds case, accents and leetspeak; keeps letters, digits and spaces. */
export function fold(text: string): string {
  let out = '';
  for (const ch of plain(text)) {
    const mapped = LEET[ch] ?? ch;
    out += /[a-z0-9]/.test(mapped) ? mapped : ' ';
  }
  return out;
}

/** The squashed form used for substring checks: no separators. */
export function squash(text: string): string {
  return fold(text).replace(/\s+/g, '');
}

/**
 * A pattern for a listed word that also catches stretched spellings: each
 * letter may repeat, and a doubled letter must stay at least doubled (so
 * "nigger" never matches the country "Niger").
 */
function stretchy(word: string): string {
  let out = '';
  for (let i = 0; i < word.length;) {
    let j = i;
    while (j < word.length && word[j] === word[i]) j++;
    out += j - i > 1 ? `${word[i]}{${j - i},}` : `${word[i]}+`;
    i = j;
  }
  return out;
}

const SLUR_RE = new RegExp(lists.slurs.map(stretchy).join('|'));
const WORD_RE = new RegExp(`^(${lists.words.map(stretchy).join('|')})$`);
// Long reserved names match anywhere; short ones ("mod", "hub") only as the whole name, plus digits.
const RESERVED_RE = new RegExp(
  lists.reserved
    .filter((r) => r.length >= 5)
    .map(stretchy)
    .join('|'),
);
const RESERVED_SHORT_RE = new RegExp(
  `^[0-9]*(${lists.reserved
    .filter((r) => r.length < 5)
    .map(stretchy)
    .join('|')})[0-9]*$`,
);

// Slurs this long can't come from two ordinary words meeting, so they match across any spaces.
const LONG_SLUR = 8;
const SPLIT_LONG_RE = new RegExp(
  lists.slurs
    .filter((w) => w.length >= LONG_SLUR)
    .map(stretchy)
    .join('|'),
);
const SPLIT_RE = new RegExp(`^(${lists.slurs.map(stretchy).join('|')})(s|z|es|ed|y|ry)?$`);
/** Ordinary phrases that spell a slur once their spaces are gone. */
const INNOCENT_RE = new RegExp(`\\b(${lists.innocent.map(stretchy).join('|')})\\b`, 'g');
/** Letters in a run of words worth joining; longer ones can't be one word cut up. */
const SPLIT_MAX = 24;

/** A listed slur cut up with spaces or punctuation. `words` is folded text, one entry per word. */
function splitSlur(words: string[]): boolean {
  if (SPLIT_LONG_RE.test(words.join(''))) return true;
  for (let i = 0; i < words.length; i++) {
    // Whole words that spell it exactly ("chi nk"), never parts of two words ("chin kick").
    let joined = words[i];
    for (let j = i + 1; j < words.length && joined.length <= SPLIT_MAX; j++) {
      joined += words[j];
      if (SPLIT_RE.test(joined)) return true;
    }
    // Spelled out letter by letter: the words at either end may hold letters of it too.
    let end = i;
    while (end < words.length && words[end].length === 1) end++;
    if (end - i >= 3 && SLUR_RE.test(words.slice(Math.max(0, i - 1), end + 1).join('')))
      return true;
  }
  return false;
}

// Endings that are never an ordinary word, so a space around the dot is no excuse...
const TLD_PLAIN = 'com|org|io|xyz|biz|eth';
// ...ones that can start a sentence ("Nice. Co-op?", "Close one. gg"), or stand after "dot"...
const TLD_SHORT = `${TLD_PLAIN}|net|gg|ru|co|ly|tv|cc|sol|ai|dev`;
const TLD_WORDS = 'me|app|link|site|online|info|shop|store';
// ...and the rest, which only count written tight: "ok. To the bank" is not "ok.to".
const TLD_ALL = `${TLD_SHORT}|${TLD_WORDS}|to|fun|club|vip|pro|live|click|finance|exchange|casino`;
const URL_RES = [
  /https?:\/\/|\bwww\s*\./,
  /\bdiscord\s*\.?\s*gg/,
  new RegExp(`[a-z0-9-]\\s*\\.(${TLD_ALL})\\b`),
  new RegExp(`[a-z0-9-]\\s+\\.\\s+(${TLD_SHORT})\\b`),
  new RegExp(`[a-z0-9-]{2,}\\.\\s+(${TLD_PLAIN})\\b`),
  new RegExp(`[a-z0-9-]\\s*[([{]\\s*dot\\s*[)\\]}]\\s*(${TLD_ALL})\\b`),
  new RegExp(`[a-z0-9-]\\s+dot\\s+(${TLD_SHORT}|${TLD_WORDS})\\b`),
  // Any other ending with a path after it.
  /\b[a-z0-9-]{2,}\.[a-z]{2,}\/[a-z0-9]/,
];

/**
 * Dots that only look like an address: a full stop with no space after it ("come on.live a
 * little": a word that ends a sentence, then an ending that starts one, then more words), and a
 * version number ("v1.0.app"). Both take the whole of what stands between spaces, so a longer
 * address never hides in one.
 */
const FULL_STOP_RE =
  /(^|\s)(on|in|it|up|out|off|ok|okay|yes|yeah|no|nah|then|so|him|her|them|there|man|bro|lol|too|again|well|sure|done|fine|pls|please)\.(club|vip|pro|live|click|finance|exchange|casino)(?=\s+[a-z])/g;
const VERSION_RE = /(^|\s)(v?\d+(?:\.\d+)+)\.(app)(?=[\s,!?]|$)/g;

function hasLink(read: string): boolean {
  const text = read.replace(FULL_STOP_RE, '$1$2. $3').replace(VERSION_RE, '$1$2 $3');
  return URL_RES.some((re) => re.test(text));
}

const WALLET_RES = [
  /\b0x[0-9a-f]{40}\b/i,
  /\bbc1[02-9ac-hj-np-z]{11,71}\b/i,
  /\b[a-z0-9-]+\.(eth|sol)\b/i,
];
/** Base58 addresses. A real one mixes digits into its letters; a long laugh does not. */
const BASE58_RE = /\b([13][a-km-zA-HJ-NP-Z1-9]{25,34}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/g;

function hasWallet(text: string): boolean {
  if (WALLET_RES.some((re) => re.test(text))) return true;
  return (text.match(BASE58_RE) ?? []).some((m) => /[0-9]/.test(m.slice(1)) && /[a-z]/i.test(m));
}

export type FilterVerdict =
  { ok: true; text: string } | { ok: false; reason: 'slur' | 'link' | 'wallet' };

/** Server check for any player text (public chat, PMs, names). */
export function checkText(text: string): FilterVerdict {
  const read = plain(text);
  if (hasLink(read)) return { ok: false, reason: 'link' };
  if (hasWallet(text.replace(INVISIBLE_RE, ''))) return { ok: false, reason: 'wallet' };
  const spoken = read
    .replace(/\b\d{2,}[\d.,]*\s?[kmb]\b/g, ' ') // "900k" is an amount, not leetspeak
    .replace(/!+(?![a-z0-9@$])/g, ' '); // a closing "!" is not an i
  const words = fold(spoken).split(/\s+/).filter(Boolean);
  if (words.some((w) => SLUR_RE.test(w) || WORD_RE.test(w))) return { ok: false, reason: 'slur' };
  // An innocent phrase leaves a "0" behind (folded text has no digits left), so its neighbors don't meet.
  const rest = words.join(' ').replace(INNOCENT_RE, '0');
  if (splitSlur(rest.split(' '))) return { ok: false, reason: 'slur' };
  return { ok: true, text };
}

/** Emoji and symbols, whose joiners and style marks belong to them. */
function isSymbol(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return code >= 0x1f000 || (code >= 0x2190 && code < 0x2c00 && code !== 0x2800);
}

/**
 * Collapses whitespace, drops invisible and direction characters (an emoji keeps its own), and
 * trims to `max` UTF-16 units without cutting a character in half.
 */
export function cleanText(text: string, max: number): string {
  let shown = '';
  let symbol = false; // the last character kept was an emoji, or one of its marks
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code < 32 || (code >= 127 && code < 160)) {
      shown += ' ';
      symbol = false;
    } else if (ch.length === 1 && code >= 0xd800 && code < 0xe000) {
      continue; // half a character
    } else if (ch.replace(INVISIBLE_RE, '') === '') {
      if (symbol && (code === 0x200d || code === 0xfe0f)) shown += ch;
    } else {
      shown += ch;
      symbol = isSymbol(ch);
    }
  }
  let out = '';
  for (const ch of shown.replace(/\s+/g, ' ').trim()) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out.replace(/[\s\u200d]+$/, '');
}

/** True for nameplates that could pass for the President, staff or a cast member. */
export function reservedName(name: string): boolean {
  const s = squash(name);
  return RESERVED_RE.test(s) || RESERVED_SHORT_RE.test(s) || !checkText(name).ok;
}

/** Client-side profanity masking (a setting, default on). */
export function maskProfanity(text: string): string {
  let out = text;
  for (const word of lists.profanity) {
    out = out.replace(
      new RegExp(word.split('').join('[^a-z]?'), 'gi'),
      (m) => m[0] + '*'.repeat(Math.max(0, m.length - 1)),
    );
  }
  return out;
}
