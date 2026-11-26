import { json } from '../_lib/db.js';
import { checkLogin, makeToken } from '../_lib/auth.js';
export async function POST(request) {
  let b = {}; try { b = await request.json(); } catch {}
  if (checkLogin(b.email, b.password)) return json({ token: makeToken() });
  await new Promise((r) => setTimeout(r, 600));
  return json({ error: 'Invalid credentials.' }, 401);
}
