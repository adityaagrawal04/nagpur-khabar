import crypto from 'node:crypto';
import { sb, json } from '../_lib/db.js';
import { checkLogin, makeToken } from '../_lib/auth.js';

export async function POST(request) {
  let b = {}; try { b = await request.json(); } catch {}
  const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || 'unknown')
    .split(',')[0].trim().slice(0, 100);
  const secret = process.env.ADMIN_TOKEN_SECRET;
  if (!secret) return json({ error: 'Login unavailable.' }, 503);

  const key = crypto.createHmac('sha256', secret).update(ip).digest('hex');
  const { data: allowed, error } = await sb().rpc('consume_admin_login_attempt', { _key: key });
  if (error || allowed !== true) {
    if (error) return json({ error: 'Login unavailable.' }, 503);
    return json({ error: 'Too many login attempts. Try again in 15 minutes.' }, 429, { 'retry-after': '900' });
  }

  if (checkLogin(b.email, b.password)) return json({ token: makeToken() });
  await new Promise((r) => setTimeout(r, 600));
  return json({ error: 'Invalid credentials.' }, 401);
}
