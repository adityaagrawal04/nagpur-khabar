import crypto from 'node:crypto';
import { sb, json } from './_lib/db.js';
import { matchesImageType } from './_lib/image.js';
const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);

async function sendEmailAlert(data) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.NOTIFY_EMAIL || process.env.ADMIN_EMAIL;
  if (!key || !to) return false;
  const lines = [
    `New event submission on Nagpur Khabar`,
    ``,
    `Event: ${data.n}`,
    `Date: ${data.d} (${data.t || 'Time TBA'})`,
    `Venue: ${data.v}`,
    `Price: ${data.p || 'Free Entry'}`,
    `Organiser: ${data.org || 'Not specified'} (${data.phone || 'No phone'})`,
    data.u ? `Link: ${data.u}` : '',
    data.det ? `Details: ${data.det}` : '',
    ``,
    `Review & approve: https://nagpurkhabar.in/#admin`
  ].filter(Boolean).join('\n');
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'Nagpur Khabar <onboarding@resend.dev>',
        to: [to],
        subject: `New Event Submission: ${data.n}`,
        text: lines
      })
    });
    return r.ok;
  } catch (e) {
    console.error('email alert failed', e?.message);
    return false;
  }
}

export async function POST(request) {
  let b; try { b = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  if (b.website) return json({ ok: true }); // honeypot
  const data = { d: str(b.d, 10), n: str(b.n, 120), c: 'mcakesf'.includes(b.c) && b.c ? b.c : 'k', v: str(b.v, 160), p: str(b.p, 60) || 'Free Entry', t: str(b.t, 40) || 'Time TBA', det: str(b.det, 1500), org: str(b.org, 100), phone: str(b.phone, 30), promo: str(b.promo, 40), discount: str(b.discount, 120), u: /^https?:\/\//i.test(b.u || '') ? str(b.u, 400) : undefined, pv: str(b.pv, 40) };
  if (typeof b.poster === 'string' && b.poster.length) {
    if (/^https?:\/\//i.test(b.poster)) {
      data.poster = b.poster.slice(0, 400);
    } else {
      const match = b.poster.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i);
      if (!match || b.poster.length >= 700000) return json({ error: 'Poster must be a valid image under 512 KB.' }, 400);
      const bytes = Buffer.from(match[2], 'base64');
      if (bytes.length > 512 * 1024 || !matchesImageType(bytes, match[1].toLowerCase()))
        return json({ error: 'Poster must be a valid image under 512 KB.' }, 400);
      data.poster = b.poster;
    }
  }
  if (!data.n || !data.v || !/^\d{4}-\d{2}-\d{2}$/.test(data.d || '')) return json({ error: 'Name, date and venue are required.' }, 400);
  Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip_hash = crypto.createHash('sha256').update(ip + (process.env.ADMIN_TOKEN_SECRET || '')).digest('hex').slice(0, 24);
  const since = new Date(Date.now() - 10 * 60e3).toISOString();
  const { count } = await sb().from('submissions').select('id', { count: 'exact', head: true }).eq('ip_hash', ip_hash).gte('created_at', since);
  if ((count || 0) >= 5) return json({ error: 'Too many submissions. Try again in a few minutes.' }, 429);
  const { error } = await sb().from('submissions').insert({ source: 'web', ip_hash, data });
  if (error) return json({ error: 'db' }, 500);
  const emailed = await sendEmailAlert(data);
  return json({ ok: true, emailed });
}
