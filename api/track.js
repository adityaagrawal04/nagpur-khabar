import { sb, json } from './_lib/db.js';
const COL = { view: 'views', wa: 'wa_shares', other: 'other_shares', ticket: 'ticket_clicks' };
export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  if (!/^[a-z0-9-]{3,80}$/.test(b.k || '') || !COL[b.t]) return json({ ok: false }, 400);
  await sb().rpc('bump_stat', { _k: b.k, _col: COL[b.t] });
  return json({ ok: true });
}
