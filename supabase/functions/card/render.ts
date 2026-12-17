// Draws a Selah picture card (1200x628 PNG) in the app's own type and colours.
import satori from 'npm:satori@0.12.2';
import { initWasm, Resvg } from 'npm:@resvg/resvg-wasm@2.6.2';
import type { Card } from '../_shared/bot.ts';

const W = 1200, H = 628;
const INK = '#152033', MUTED = '#566377', LAPIS = '#1f4fa8', GOLD = '#8a6212', LINE = '#d4dbe5';
const NIGHT = '#0c1220', NIGHT_INK = '#e6ebf3', NIGHT_GOLD = '#e0b65c', NIGHT_MUTED = '#9aa6ba', GOLD_SOFT = '#f4e9d2';

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: (Node | string)[]): Node => ({
  type, props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children },
});

const brand = (color: string) => h('div', { fontFamily: 'Gloock', fontSize: 52, color }, 'Selah');
const kicker = (text: string, color: string) => h('div', { fontFamily: 'Figtree', fontWeight: 600, fontSize: 34, color }, text);
// Long titles ("Genesis 50; Exodus 1-2") step down so they stay on one or two lines.
const titleSize = (t: string) => (t.length <= 14 ? 120 : t.length <= 22 ? 96 : t.length <= 32 ? 76 : 60);
const quoteSize = (q: string) => (q.length <= 60 ? 42 : q.length <= 90 ? 38 : 34);

function tree(c: Card): Node {
  if (c.v === 'night') {
    return h('div', { width: W, height: H, background: NIGHT, padding: '56px 68px', flexDirection: 'column', justifyContent: 'space-between' },
      h('div', { justifyContent: 'space-between', alignItems: 'baseline' }, brand(NIGHT_GOLD), kicker(c.k ?? 'Verse for today', NIGHT_MUTED)),
      h('div', { fontFamily: 'Source Serif', fontSize: (c.q ?? '').length <= 80 ? 68 : 56, lineHeight: 1.25, color: NIGHT_INK }, `“${c.q ?? ''}”`),
      h('div', { fontFamily: 'Gloock', fontSize: 52, color: NIGHT_GOLD }, c.r ?? c.t));
  }
  if (c.v === 'streak') {
    return h('div', { width: W, height: H, background: GOLD_SOFT, padding: '56px 68px', flexDirection: 'column', justifyContent: 'space-between' },
      brand(LAPIS),
      h('div', { alignItems: 'center', gap: 56 },
        h('div', { fontFamily: 'Gloock', fontSize: 280, lineHeight: 0.9, color: GOLD }, c.t),
        h('div', { fontFamily: 'Gloock', fontSize: 80, lineHeight: 1.05, color: INK, flexDirection: 'column' }, h('div', {}, 'days in'), h('div', {}, 'a row'))),
      h('div', { fontFamily: 'Figtree', fontWeight: 600, fontSize: 36, color: MUTED }, c.q ?? ''));
  }
  // reading, welcome, milestone: white card with the book-group band
  const band = c.g && /^#[0-9a-f]{6}$/i.test(c.g) ? c.g : LAPIS;
  const curly = (t: string) => t.replace(/"([^"]*)"/g, '“$1”');
  const quote = c.q ? (c.v === 'milestone' || /^["“]/.test(c.q) ? curly(c.q) : `“${c.q}”`) : '';
  return h('div', { width: W, height: H, background: '#ffffff', flexDirection: 'column' },
    h('div', { height: 28, background: band }),
    h('div', { flexGrow: 1, padding: '48px 68px 56px', flexDirection: 'column', justifyContent: 'space-between', borderLeft: `2px solid ${LINE}`, borderRight: `2px solid ${LINE}`, borderBottom: `2px solid ${LINE}` },
      h('div', { justifyContent: 'space-between', alignItems: 'baseline' }, brand(LAPIS), kicker(c.k ?? '', GOLD)),
      h('div', { fontFamily: 'Gloock', fontSize: titleSize(c.t), lineHeight: 1.05, color: INK }, c.t),
      h('div', { flexDirection: 'column', gap: 10 },
        h('div', { fontFamily: 'Source Serif', fontStyle: 'italic', fontSize: quoteSize(quote), lineHeight: 1.35, color: MUTED }, quote),
        ...(c.r && c.v === 'reading' ? [h('div', { fontFamily: 'Figtree', fontWeight: 600, fontSize: 28, color: GOLD }, c.r)] : [])),
      h('div', { width: 160, height: 6, background: GOLD })));
}

let ready: Promise<{ name: string; data: ArrayBuffer; weight: 400 | 600; style: 'normal' | 'italic' }[]> | null = null;
function setup(wasmUrl: string) {
  return (ready ??= (async () => {
    await initWasm(fetch(wasmUrl));
    const font = async (file: string) => (await Deno.readFile(new URL(`./fonts/${file}`, import.meta.url))).buffer as ArrayBuffer;
    return [
      { name: 'Gloock', data: await font('gloock-latin-400-normal.woff'), weight: 400 as const, style: 'normal' as const },
      { name: 'Source Serif', data: await font('source-serif-4-latin-400-normal.woff'), weight: 400 as const, style: 'normal' as const },
      { name: 'Source Serif', data: await font('source-serif-4-latin-400-italic.woff'), weight: 400 as const, style: 'italic' as const },
      { name: 'Figtree', data: await font('figtree-latin-600-normal.woff'), weight: 600 as const, style: 'normal' as const },
    ];
  })());
}

export const RESVG_WASM = 'https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm';

export async function renderCard(c: Card, wasmUrl = RESVG_WASM): Promise<Uint8Array> {
  const fonts = await setup(wasmUrl);
  // deno-lint-ignore no-explicit-any
  const svg = await satori(tree(c) as any, { width: W, height: H, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
}
