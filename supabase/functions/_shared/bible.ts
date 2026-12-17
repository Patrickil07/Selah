// Book names, chapter sizes and the reference parser ("John 3:16", "ps 23", "1 cor 13:4-7").
import data from './chapters.json' with { type: 'json' };

export const NAMES: string[] = data.names;
export const VERSES: number[][] = data.verses; // VERSES[book][chapter0] = verse count
export const WORDS: number[][] = data.words;

/** Book groups, matching the colours of the canon strip in the app. */
export const GROUPS = [
  { name: 'Law', from: 0, to: 4, color: '#1f4fa8' },
  { name: 'History', from: 5, to: 16, color: '#3a7d6b' },
  { name: 'Poetry', from: 17, to: 21, color: '#8a5aa8' },
  { name: 'Major Prophets', from: 22, to: 26, color: '#b4522f' },
  { name: 'Minor Prophets', from: 27, to: 38, color: '#d0874a' },
  { name: 'Gospels', from: 39, to: 42, color: '#a8771a' },
  { name: 'Acts', from: 43, to: 43, color: '#6d8a2c' },
  { name: 'Paul', from: 44, to: 56, color: '#2f7fb4' },
  { name: 'General Letters', from: 57, to: 64, color: '#5b6fb8' },
  { name: 'Revelation', from: 65, to: 65, color: '#9b3557' },
];
export const groupOf = (book: number) => GROUPS.find((g) => book >= g.from && book <= g.to)!;

/** A passage: one book, from chapter:verse to chapter:verse (all 1-based, inclusive). */
export interface Passage {
  book: number;
  c1: number;
  v1: number;
  c2: number;
  v2: number;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// Extra short forms people type; every book also matches any prefix of its name of 3+ letters.
const ALIASES: Record<string, string> = {
  gen: 'Genesis', ex: 'Exodus', exo: 'Exodus', lev: 'Leviticus', num: 'Numbers', deut: 'Deuteronomy', dt: 'Deuteronomy',
  josh: 'Joshua', judg: 'Judges', jdg: 'Judges', ru: 'Ruth', sam: '1 Samuel', ki: '1 Kings', chr: '1 Chronicles',
  neh: 'Nehemiah', est: 'Esther', jb: 'Job', ps: 'Psalms', psa: 'Psalms', psalm: 'Psalms', pss: 'Psalms',
  prov: 'Proverbs', pr: 'Proverbs', prv: 'Proverbs', eccl: 'Ecclesiastes', ecc: 'Ecclesiastes', qoh: 'Ecclesiastes',
  song: 'Song of Solomon', sos: 'Song of Solomon', songofsongs: 'Song of Solomon', canticles: 'Song of Solomon',
  isa: 'Isaiah', is: 'Isaiah', jer: 'Jeremiah', lam: 'Lamentations', ezek: 'Ezekiel', eze: 'Ezekiel', dan: 'Daniel',
  hos: 'Hosea', ob: 'Obadiah', obad: 'Obadiah', jon: 'Jonah', mic: 'Micah', nah: 'Nahum', hab: 'Habakkuk',
  zeph: 'Zephaniah', hag: 'Haggai', zech: 'Zechariah', zec: 'Zechariah', mal: 'Malachi',
  mt: 'Matthew', matt: 'Matthew', mk: 'Mark', mrk: 'Mark', lk: 'Luke', jn: 'John', jhn: 'John',
  ac: 'Acts', rom: 'Romans', ro: 'Romans', gal: 'Galatians', eph: 'Ephesians', phil: 'Philippians', php: 'Philippians',
  col: 'Colossians', thess: '1 Thessalonians', th: '1 Thessalonians', tim: '1 Timothy', tit: 'Titus',
  phlm: 'Philemon', philem: 'Philemon', heb: 'Hebrews', jas: 'James', jm: 'James', pet: '1 Peter', pe: '1 Peter',
  jud: 'Jude', jude: 'Jude', rev: 'Revelation', re: 'Revelation', revelations: 'Revelation', apocalypse: 'Revelation',
};

const NUMBERED = /^(1|2|3|iii|ii|i|first|second|third)/;
const ORD: Record<string, string> = { i: '1', ii: '2', iii: '3', first: '1', second: '2', third: '3' };

/** Finds a book from what someone typed ("1cor", "first corinthians", "Jn"). */
export function findBook(raw: string): number | null {
  let s = norm(raw);
  let num = '';
  const m = s.match(NUMBERED);
  if (m && s.length > m[0].length && !/^\d+$/.test(s)) {
    // "1john", "iijohn", "firstpeter" (but not "isaiah": i + saiah only counts if a numbered book matches)
    const n = ORD[m[0]] ?? m[0];
    const rest = s.slice(m[0].length);
    const hit = lookup(n, rest);
    if (hit !== null) return hit;
  }
  const direct = lookup('', s);
  if (direct !== null) return direct;
  return null;

  function lookup(n: string, rest: string): number | null {
    if (!rest) return null;
    const alias = ALIASES[rest];
    if (alias) {
      const base = alias.replace(/^\d /, '');
      const name = n ? `${n} ${base}` : alias;
      const i = NAMES.indexOf(name);
      if (i >= 0) return i;
    }
    for (let i = 0; i < NAMES.length; i++) {
      const parts = NAMES[i].match(/^(\d) (.+)$/);
      const bn = parts ? parts[1] : '';
      const base = norm(parts ? parts[2] : NAMES[i]);
      if (bn !== n) continue;
      if (base === rest || (rest.length >= 3 && base.startsWith(rest))) return i;
    }
    num = n;
    return null;
  }
}

/**
 * Parses a reference. Returns null when the text isn't one.
 * Accepts "John 3:16", "John 3:16-18", "John 3", "John 3-4", "Ps 23:1-4", "Romans 8:28-9:1", "John 3.16".
 */
export function parseReference(text: string): Passage | null {
  const m = text.trim().match(/^((?:[123]|i{1,3}|first|second|third)?\s*[a-z][a-z .]*?)\s*(\d+)(?:\s*[:. ]\s*(\d+))?(?:\s*[-–—]\s*(\d+)(?:\s*[:.]\s*(\d+))?)?\s*$/i);
  if (!m) return null;
  const book = findBook(m[1]);
  if (book === null) return null;
  const chapters = VERSES[book].length;
  // One-chapter books: "Jude 3" means verse 3, "Jude 3-5" verses 3 to 5.
  if (chapters === 1 && m[3] === undefined && !(m[2] === '1' && m[4] === undefined)) {
    m[3] = m[2];
    m[2] = '1';
  }
  const c1 = +m[2];
  if (c1 < 1 || c1 > chapters) return null;
  let p: Passage;
  if (m[3] === undefined) {
    // "John 3" or "John 3-4"
    const c2 = m[4] !== undefined && m[5] === undefined ? +m[4] : c1;
    if (c2 < c1 || c2 > chapters) return null;
    p = { book, c1, v1: 1, c2, v2: VERSES[book][c2 - 1] };
  } else {
    const v1 = +m[3];
    if (m[4] === undefined) p = { book, c1, v1, c2: c1, v2: v1 };
    else if (m[5] === undefined) p = { book, c1, v1, c2: c1, v2: +m[4] };
    else p = { book, c1, v1, c2: +m[4], v2: +m[5] };
  }
  if (p.c2 > chapters || p.c2 < p.c1) return null;
  if (p.v1 < 1 || p.v1 > VERSES[book][p.c1 - 1]) return null;
  p.v2 = Math.min(p.v2, VERSES[book][p.c2 - 1]);
  if (p.c1 === p.c2 && p.v2 < p.v1) return null;
  return p;
}

/** "Genesis 1", "John 3:16", "John 3:16-18", "Genesis 1-3", "Romans 8:28-9:1". */
export function passageName(p: Passage): string {
  const n = NAMES[p.book];
  const whole1 = p.v1 === 1;
  const whole2 = p.v2 === VERSES[p.book][p.c2 - 1];
  if (whole1 && whole2) return p.c1 === p.c2 ? `${n} ${p.c1}` : `${n} ${p.c1}-${p.c2}`;
  if (p.c1 === p.c2) return p.v1 === p.v2 ? `${n} ${p.c1}:${p.v1}` : `${n} ${p.c1}:${p.v1}-${p.v2}`;
  return `${n} ${p.c1}:${p.v1}-${p.c2}:${p.v2}`;
}

const lev = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // a swapped pair of letters ("Jhon") counts as one typo
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
};

/** For a near-miss like "Jhon 3 16", the reference it most likely meant ("John 3:16"), else null. */
export function suggestReference(text: string): Passage | null {
  const m = text.trim().match(/^((?:[123]\s*)?[a-z]{3,})\s*(\d+.*)$/i);
  if (!m) return null;
  const typed = norm(m[1]);
  let best = -1, bestD = 3;
  NAMES.forEach((n, i) => {
    const d = lev(typed, norm(n));
    if (d < bestD) { bestD = d; best = i; }
  });
  if (best < 0 || bestD > Math.max(1, Math.floor(typed.length / 4))) return null;
  return parseReference(`${NAMES[best]} ${m[2]}`);
}
