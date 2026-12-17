// Turns Bible text into WhatsApp messages: bold verse numbers, one chapter per message,
// never split mid-verse, never longer than WhatsApp's 4,096 characters.
import { NAMES, passageName, type Passage } from './bible.ts';

export interface Verse { book: number; chapter: number; verse: number; text: string }

export const MAX_TEXT = 4096;      // WhatsApp's limit for one text message
export const MAX_INTRO = 700;      // verses that ride inside the daily template body (limit 1,024 with the rest of the text)

const line = (v: Verse) => `*${v.verse}* ${v.text}`;

/** Groups verses by chapter, in order. */
function byChapter(verses: Verse[]): Verse[][] {
  const out: Verse[][] = [];
  for (const v of verses) {
    const last = out[out.length - 1];
    if (last && last[0].book === v.book && last[0].chapter === v.chapter) last.push(v);
    else out.push([v]);
  }
  return out;
}

const heading = (vs: Verse[], chapterLen: (b: number, c: number) => number) => {
  const a = vs[0], z = vs[vs.length - 1];
  const whole = a.verse === 1 && z.verse === chapterLen(a.book, a.chapter);
  return whole ? `${NAMES[a.book]} ${a.chapter}` : passageName({ book: a.book, c1: a.chapter, v1: a.verse, c2: z.chapter, v2: z.verse });
};

/**
 * The text messages for a run of verses: each chapter starts a new message headed by its name,
 * and a long chapter carries on into the next message at a verse boundary.
 */
export function chapterMessages(verses: Verse[], chapterLen: (b: number, c: number) => number): string[] {
  const out: string[] = [];
  for (const ch of byChapter(verses)) {
    const lines = ch.map(line);
    const head = `*${heading(ch, chapterLen)}*`;
    const total = head.length + lines.reduce((a, l) => a + l.length + 2, 0);
    // Split a long chapter into evenly sized parts, so no message ends up with just a verse or two.
    const target = total / Math.ceil(total / MAX_TEXT);
    let cur = head;
    for (const l of lines) {
      if (cur.length + 2 + l.length > MAX_TEXT || (cur.length >= target && cur !== head)) {
        out.push(cur);
        cur = l;
      } else cur += '\n\n' + l;
    }
    out.push(cur);
  }
  return out;
}

/**
 * The opening verses for the daily template, on one line (template variables can't hold line breaks),
 * and how many verses that covers. Always at least one verse.
 */
export function introVerses(verses: Verse[]): { text: string; count: number } {
  let text = '';
  let count = 0;
  for (const v of verses) {
    if (v.book !== verses[0].book || v.chapter !== verses[0].chapter) break;
    const add = (text ? ' ' : '') + line(v);
    if (count > 0 && text.length + add.length > MAX_INTRO) break;
    text += add;
    count++;
  }
  return { text: text.replace(/\s{4,}/g, ' '), count };
}

/** The key verse shown on the picture card: the shortest striking verse in the first chapter, 40 to 110 letters. */
export function keyVerse(verses: Verse[]): Verse {
  const first = verses.filter((v) => v.book === verses[0].book && v.chapter === verses[0].chapter);
  const fits = first.filter((v) => v.text.length >= 40 && v.text.length <= 110);
  const pick = (fits.length ? fits : first).slice().sort((a, b) => scoreVerse(b) - scoreVerse(a))[0];
  return pick ?? verses[0];
}
// Favour verses that read well alone: spoken words, "God"/"LORD", no list of names, no leading "And".
function scoreVerse(v: Verse) {
  const t = v.text;
  let s = 0;
  if (/God|LORD|Jesus|Lord|Spirit/.test(t)) s += 2;
  if (/said|saith|Let |Behold|Blessed|light|love|peace|word/.test(t)) s += 2;
  if (/^(And|But|Then|Now|So) /.test(t)) s -= 1;
  if (/begat|son of|sons of/.test(t)) s -= 3;
  return s - Math.abs(t.length - 70) / 40;
}

/** A passage's verses as messages (for lookups like "John 3:16"). */
export function passageMessages(p: Passage, verses: Verse[], chapterLen: (b: number, c: number) => number): string[] {
  if (p.c1 === p.c2 && p.v1 === p.v2 && verses.length === 1) return [`*${passageName(p)}*\n\n${verses[0].text}`];
  return chapterMessages(verses, chapterLen);
}

/** The verse text for a template's key-verse slot: straight quotes, ending without a dangling colon. */
export const quoteVerse = (t: string) => t.replace(/[:;,]$/, '.');
