import { assertEquals } from 'jsr:@std/assert@1';
import { parseReference, passageName, suggestReference } from '../_shared/bible.ts';

const name = (s: string) => {
  const p = parseReference(s);
  return p ? passageName(p) : null;
};

Deno.test('reads the references people type', () => {
  const cases: [string, string | null][] = [
    ['John 3:16', 'John 3:16'], ['jn 3:16-18', 'John 3:16-18'], ['Ps 23', 'Psalms 23'], ['psalm 119:105', 'Psalms 119:105'],
    ['1 cor 13:4-7', '1 Corinthians 13:4-7'], ['1cor13', '1 Corinthians 13'], ['First Peter 5:7', '1 Peter 5:7'],
    ['II Kings 2', '2 Kings 2'], ['Isaiah 40:31', 'Isaiah 40:31'], ['Is 53', 'Isaiah 53'], ['Song of Solomon 2:4', 'Song of Solomon 2:4'],
    ['Rev 22', 'Revelation 22'], ['Genesis 1-3', 'Genesis 1-3'], ['Romans 8:28-9:1', 'Romans 8:28-9:1'], ['John 3.16', 'John 3:16'],
    ['Romans 8 28', 'Romans 8:28'], ['Jude 3', 'Jude 1:3'], ['Philemon 1', 'Philemon 1'], ['Phil 4:13', 'Philippians 4:13'],
    ['hello', null], ['gen 51', null], ['John 3:99', null], ['thanks', null], ['amen 1', null],
  ];
  for (const [input, want] of cases) assertEquals(name(input), want, input);
});

Deno.test('suggests a reference for a near-miss', () => {
  const s = (t: string) => {
    const p = suggestReference(t);
    return p ? passageName(p) : null;
  };
  assertEquals(s('Jhon 3 16'), 'John 3:16');
  assertEquals(s('Mathew 5:3'), 'Matthew 5:3');
  assertEquals(s('Pslams 23'), 'Psalms 23');
  assertEquals(s('Hello 3'), null);
});
