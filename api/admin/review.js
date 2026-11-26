import { sb, json } from '../_lib/db.js';
import { isAdmin } from '../_lib/auth.js';
import { sendText } from '../_lib/wa.js';
import { makeKey } from '../_lib/key.js';
const MAP = { approve: 'approved', reject: 'rejected', done: 'done' };
export async function POST(request) {
  if (!isAdmin(request)) return json({ error: 'unauthorized' }, 401);
  const { id, action, event } = await request.json().catch(() => ({}));
  if (!id || !MAP[action]) return json({ error: 'bad request' }, 400);
  const { data: row } = await sb().from('submissions').select('wa_from,data,status').eq('id', id).maybeSingle();
  if (!row) return json({ error: 'not found' }, 404);
  await sb().from('submissions').update({ status: MAP[action] }).eq('id', id);
  let notified = false;
  if (action === 'approve' && row.status === 'pending' && row.wa_from) {
    const ev = event?.n && event?.d ? event : row.data; // the event as finally published (admin may have edited it)
    const k = makeKey(ev);
    await sb().from('event_owners').upsert({ k, wa_to: row.wa_from, org: ev.org || null, event_name: ev.n, event_date: ev.d, submission_id: id });
    notified = await sendText(row.wa_from, `🎉 "${ev.n}" is now live on Nagpur Khabar!\nShare this link: https://nagpurkhabar.in/?e=${k}\n\nWe'll send you the stats after your event.`);
  }
  return json({ ok: true, notified });
}
