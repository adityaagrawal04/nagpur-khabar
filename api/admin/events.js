import { sb, json } from '../_lib/db.js';
import { isAdmin } from '../_lib/auth.js';
import { makeKey } from '../_lib/key.js';
export async function PUT(request) {
  if (!isAdmin(request)) return json({ error: 'unauthorized' }, 401);
  const { events } = await request.json().catch(() => ({}));
  if (!Array.isArray(events) || events.length > 800 || events.some((e) => !e || !e.n || !e.v || !/^\d{4}-\d{2}-\d{2}$/.test(e.d || '')))
    return json({ error: 'invalid events' }, 400);
  const seen = new Set();
  const items = events.map((e) => { // stable id per event, used for stats
    let k = e.k || makeKey(e), n = 2;
    while (seen.has(k)) k = `${makeKey(e)}-${n++}`;
    seen.add(k);
    return { ...e, k };
  });
  const { error } = await sb().rpc('replace_events', { items });
  return error ? json({ error: 'db' }, 500) : json({ ok: true, count: items.length });
}
