import { sb, json } from '../_lib/db.js';
import { isAdmin } from '../_lib/auth.js';

export async function GET(request) {
  if (!isAdmin(request)) return json({ error: 'unauthorized' }, 401);
  const db = sb();
  const [statsRes, ownersRes] = await Promise.all([
    db.from('event_stats').select('k,views,wa_shares,other_shares,ticket_clicks,updated_at').order('views', { ascending: false }),
    db.from('event_owners').select('k,org,event_name,event_date,attempts,stats_sent_at')
  ]);
  if (statsRes.error) return json({ error: 'db' }, 500);
  const ownerMap = Object.fromEntries((ownersRes.data || []).map((o) => [o.k, o]));
  return json({ stats: statsRes.data || [], owners: ownerMap });
}
