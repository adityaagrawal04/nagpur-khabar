import { sb, json } from '../_lib/db.js';
import { isAdmin } from '../_lib/auth.js';
export async function GET(request) {
  if (!isAdmin(request)) return json({ error: 'unauthorized' }, 401);
  const { data, error } = await sb().from('submissions').select('id,created_at,source,wa_from,data').eq('status', 'pending').order('created_at', { ascending: false });
  if (error) return json({ error: 'db' }, 500);
  return json(data.map((r) => ({ ...r.data, id: r.id, submittedAt: r.created_at, src: r.source })));
}
