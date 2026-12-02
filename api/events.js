import { sb, json } from './_lib/db.js';

const isUnofficialNagpurReads = (event) => {
  const name = String(event?.n || '').toLowerCase();
  const details = String(event?.det || '').toLowerCase();
  return name.includes('nagpur reads') && (name.includes('unofficial') || details.includes('unofficial'));
};

const normalizePoster = (row) => {
  const event = row?.data && typeof row.data === 'object' ? row.data : {};
  const poster = [event.poster, event.posterUrl, event.poster_url, event.imageUrl, event.image_url, event.flyer, event.banner]
    .find((value) => typeof value === 'string' && value.trim());
  return poster && !event.poster ? { ...event, poster: poster.trim() } : event;
};

export async function GET() {
  const { data, error } = await sb().from('events').select('data').order('d').order('pos');
  if (error) return json({ error: 'db' }, 500);
  const events = (data || []).map(normalizePoster).filter((event) => !isUnofficialNagpurReads(event));
  return json(events, 200, { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=86400' });
}
