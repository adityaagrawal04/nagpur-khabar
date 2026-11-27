import { sb, json } from './_lib/db.js';
export async function GET() {
  const { data, error } = await sb().from('events').select('data').order('d').order('pos');
  if (error) return json({ error: 'db' }, 500);
  return json(data.map((r) => r.data), 200, { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=86400' });
}
