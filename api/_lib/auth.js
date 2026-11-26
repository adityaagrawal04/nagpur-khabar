import crypto from 'node:crypto';
const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(h(a), h(b));
const sig = (p) => crypto.createHmac('sha256', process.env.ADMIN_TOKEN_SECRET || '').update(p).digest('base64url');

export function checkLogin(email, pass) {
  if (!process.env.ADMIN_PASSWORD || !process.env.ADMIN_TOKEN_SECRET) return false;
  const a = same(String(email || '').trim().toLowerCase(), String(process.env.ADMIN_EMAIL || '').trim().toLowerCase());
  const b = same(pass || '', process.env.ADMIN_PASSWORD);
  return a && b;
}
export function makeToken(days = 14) {
  const p = Buffer.from(JSON.stringify({ exp: Date.now() + days * 864e5 })).toString('base64url');
  return `${p}.${sig(p)}`;
}
export function isAdmin(request) {
  const t = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const [p, s] = t.split('.');
  if (!p || !s || !process.env.ADMIN_TOKEN_SECRET) return false;
  const good = sig(p);
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return false;
  try { return JSON.parse(Buffer.from(p, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
