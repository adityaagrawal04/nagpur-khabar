import crypto from 'node:crypto';
import { sb } from './_lib/db.js';
import { sendText } from './_lib/wa.js';
import { parseEvent, finish, TEMPLATE } from './_lib/parse.js';
import { extractEvent } from './_lib/extract.js';
import { fetchMedia } from './_lib/media.js';

export function GET(request) {
  const q = new URL(request.url).searchParams;
  if (process.env.WHATSAPP_VERIFY_TOKEN && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN)
    return new Response(q.get('hub.challenge'));
  return new Response('forbidden', { status: 403 });
}

async function handle(m) {
  const db = sb();
  const seen = async (table, col) => (await db.from(table).select('id', { head: true, count: 'exact' }).eq(col, m.id)).count;
  if ((await seen('submissions', 'wa_message_id')) || (await seen('wa_media', 'message_id'))) return; // Meta retry
  if (!['text', 'image'].includes(m.type)) return void (await sendText(m.from, 'Please send your event as a poster image and/or text 🙌'));

  const text = (m.text?.body || m.image?.caption || '').trim();
  const media = m.type === 'image' ? await fetchMedia(m.image.id) : null;
  const recent = new Date(Date.now() - 15 * 60e3).toISOString();

  // Poster sent right after details: attach it to that submission.
  if (media && !text) {
    const { data: last } = await db.from('submissions').select('id,data').eq('wa_from', m.from).eq('status', 'pending').gte('created_at', recent).order('created_at', { ascending: false }).limit(1);
    if (last?.[0] && !last[0].data.poster) {
      await db.from('submissions').update({ data: { ...last[0].data, poster: media.url } }).eq('id', last[0].id);
      return void (await sendText(m.from, '📸 Added your poster to your event.'));
    }
  }

  let r = parseEvent(text, m.from);
  if (!r.ok) {
    const ex = await extractEvent({ text, image: media && { data: media.b64, type: media.type }, from: m.from });
    if (ex) r = finish(ex);
  }

  let poster = media?.url, usedMedia;
  if (!poster) {
    const { data: pm } = await db.from('wa_media').select('id,url').eq('wa_from', m.from).gte('created_at', recent).order('created_at', { ascending: false }).limit(1);
    if (pm?.[0]) { poster = pm[0].url; usedMedia = pm[0].id; }
  }

  if (r.ok) {
    if (poster) r.data.poster = poster;
    const { error } = await db.from('submissions').insert({ source: 'whatsapp', wa_from: m.from, wa_message_id: m.id, data: r.data });
    if (error) { if (error.code === '23505') return; throw error; }
    if (usedMedia) await db.from('wa_media').delete().eq('id', usedMedia);
    return void (await sendText(m.from, `✅ Got it!\n*${r.data.n}*\n🗓 ${r.data.d} ${r.data.t || ''}\n📍 ${r.data.v}\n\nOur city desk will review it and message you when it's live. After the event we'll send you how your listing performed 📊`));
  }
  if (media) {
    await db.from('wa_media').insert({ wa_from: m.from, message_id: m.id, url: media.url });
    return void (await sendText(m.from, `Got your poster 📸 I still need: ${r.missing.join(', ')}.\nJust reply with those details.`));
  }
  const hi = text.length < 12;
  await sendText(m.from, hi ? `Hi! 👋 Forward your event poster and details to this number and we'll list it.\n\nOr send it like this:\n\n${TEMPLATE}` : `Almost there! I still need: ${r.missing.join(', ')}.`);
}

export async function POST(request) {
  const raw = await request.text();
  const want = 'sha256=' + crypto.createHmac('sha256', process.env.META_APP_SECRET || '').update(raw).digest('hex');
  const got = request.headers.get('x-hub-signature-256') || '';
  if (!process.env.META_APP_SECRET || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return new Response('bad signature', { status: 401 });
  let body; try { body = JSON.parse(raw); } catch { return new Response('ok'); }
  for (const entry of body.entry || []) for (const ch of entry.changes || []) for (const m of ch.value?.messages || []) {
    try { await handle(m); } catch (e) { console.error('wa msg failed', e?.message); }
  }
  return new Response('ok');
}
