import { sb, json } from './_lib/db.js';
import { isAdmin } from './_lib/auth.js';

const validItem = (x) =>
  x && typeof x === 'object' && typeof x.n === 'string' && x.n.trim() && typeof x.a === 'string' && x.a.trim();

export async function GET() {
  const { data, error } = await sb().from('directory_items').select('kind,data').order('pos');
  if (error) return json({ error: 'db' }, 500);
  const food = [];
  const places = [];
  for (const row of data || []) {
    if (row.kind === 'food') food.push(row.data);
    else if (row.kind === 'places') places.push(row.data);
  }
  return json({ food, places }, 200, { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=86400' });
}

export async function PUT(request) {
  if (!isAdmin(request)) return json({ error: 'unauthorized' }, 401);
  const { kind, items } = await request.json().catch(() => ({}));
  if ((kind !== 'food' && kind !== 'places') || !Array.isArray(items) || items.length > 500 || !items.every(validItem))
    return json({ error: 'invalid directory items' }, 400);
  const { error } = await sb().rpc('replace_directory', { target_kind: kind, items });
  return error ? json({ error: 'db' }, 500) : json({ ok: true, kind, count: items.length });
}
