export const slug = (n) => String(n || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
const fnv = (s) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
export const makeKey = (e) => `${e.d}-${slug(e.n) || fnv(String(e.n || ''))}`;
export const istToday = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export const toWa = (phone) => { const d = String(phone || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d.length >= 11 && d.length <= 13 ? d : null; };
