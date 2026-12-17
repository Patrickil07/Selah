// Reading plans. Same plans and the same portion split as the app (web/index.html, "Reading plan"),
// so a subscriber's Day 12 on WhatsApp is the same reading as Day 12 in Selah.
import { NAMES, VERSES, WORDS, type Passage } from './bible.ts';

type Ch = [number, number]; // [book, chapter0]
const chRange = (b0: number, b1: number) => {
  const a: Ch[] = [];
  for (let b = b0; b <= b1; b++) VERSES[b].forEach((_, c) => a.push([b, c]));
  return a;
};

export const PLANS = [
  { id: 'bible', name: 'Whole Bible in a year', sub: 'Genesis to Revelation', ch: () => chRange(0, 65), daily: 365 },
  { id: 'nt', name: 'New Testament in 3 months', sub: 'Matthew to Revelation', ch: () => chRange(39, 65), daily: 90 },
  { id: 'gospels', name: 'The Gospels in a month', sub: 'Matthew, Mark, Luke and John', ch: () => chRange(39, 42), daily: 30 },
  { id: 'wisdom', name: 'Psalms and Proverbs', sub: 'One psalm or proverb at a time', ch: () => chRange(18, 19), daily: 181 },
];
export const planOf = (id: string) => PLANS.find((p) => p.id === id) ?? PLANS[0];

const cache: Record<string, Ch[][]> = {};
/** Splits a plan into its daily portions of roughly equal reading time, keeping chapters whole. */
export function portions(id: string): Ch[][] {
  if (cache[id]) return cache[id];
  const p = planOf(id), n = p.daily, ch = p.ch(), w = ch.map(([b, c]) => WORDS[b][c]);
  const tot = w.reduce((a, x) => a + x, 0);
  const out: Ch[][] = [];
  let i = 0, acc = 0;
  for (let k = 0; k < n && i < ch.length; k++) {
    const target = tot * (k + 1) / n, cur: Ch[] = [];
    while (i < ch.length && (k === n - 1 || cur.length === 0 || (acc + w[i] / 2 <= target && ch.length - i > n - k - 1))) {
      cur.push(ch[i]);
      acc += w[i];
      i++;
    }
    out.push(cur);
  }
  return (cache[id] = out);
}

/** A portion as whole-chapter passages, one per book ("Genesis 50" + "Exodus 1-2"). */
export function portionPassages(portion: Ch[]): Passage[] {
  const out: Passage[] = [];
  for (const [b, c] of portion) {
    const last = out[out.length - 1];
    if (last && last.book === b && last.c2 === c) {
      last.c2 = c + 1;
      last.v2 = VERSES[b][c];
    } else out.push({ book: b, c1: c + 1, v1: 1, c2: c + 1, v2: VERSES[b][c] });
  }
  return out;
}

/** "Genesis 1-3" or "Genesis 50; Exodus 1-2". */
export function portionName(portion: Ch[]): string {
  return portionPassages(portion)
    .map((p) => (p.c1 === p.c2 ? `${NAMES[p.book]} ${p.c1}` : `${NAMES[p.book]} ${p.c1}-${p.c2}`))
    .join('; ');
}

export const portionMinutes = (portion: Ch[]) =>
  Math.max(1, Math.round(portion.reduce((a, [b, c]) => a + WORDS[b][c], 0) / 180));
