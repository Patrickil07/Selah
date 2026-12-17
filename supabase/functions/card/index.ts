// GET /functions/v1/card?v=reading&t=Genesis%201-3&...&s=<signature>  ->  1200x628 PNG
// WhatsApp downloads these as the picture at the top of each message.
import { readCard } from '../_shared/cards.ts';
import { need } from '../_shared/env.ts';
import { renderCard } from './render.ts';

Deno.serve(async (req) => {
  const card = await readCard(new URL(req.url), need('CARD_SECRET'));
  if (!card) return new Response('Not found', { status: 404 });
  const png = await renderCard(card);
  return new Response(png.slice().buffer as ArrayBuffer, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' } });
});
