export const CATS = { m: 'Music', c: 'Comedy', a: 'Arts & Books', k: 'Community', s: 'Sports', e: 'Expos & Fairs', f: 'Family & Festive' };
const CAT_WORDS = { music: 'm', gig: 'm', concert: 'm', comedy: 'c', standup: 'c', art: 'a', arts: 'a', book: 'a', books: 'a', theatre: 'a', community: 'k', meetup: 'k', workshop: 'k', sports: 's', sport: 's', run: 's', expo: 'e', fair: 'e', market: 'e', family: 'f', festive: 'f', festival: 'f' };
const KEYS = { event: 'n', name: 'n', title: 'n', category: 'cat', date: 'date', time: 't', venue: 'v', place: 'v', location: 'v', price: 'p', entry: 'p', organiser: 'org', organizer: 'org', host: 'org', link: 'u', tickets: 'u', details: 'det', about: 'det', description: 'det', contact: 'phone', phone: 'phone' };
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ymd = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};
export function parseDate(s, now = new Date()) {
  s = String(s || '').trim().toLowerCase();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (m) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,})\.?,?\s*(\d{4})?$/);
  if (m) {
    const mo = MON.indexOf(m[2].slice(0, 3)) + 1;
    if (!mo) return null;
    let y = m[3] ? +m[3] : now.getUTCFullYear();
    let r = ymd(y, mo, +m[1]);
    if (r && !m[3] && new Date(r) < new Date(now.getTime() - 30 * 864e5)) r = ymd(y + 1, mo, +m[1]);
    return r;
  }
  return null;
}
export function finish(data, today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)) {
  const missing = [];
  if (!data.n) missing.push('Event name');
  if (!data.d) missing.push('Date (like 25 Dec 2026)');
  else if (data.d < today) missing.push('Date (that date has passed)');
  if (!data.v) missing.push('Venue');
  Object.keys(data).forEach((k) => (data[k] === undefined || data[k] === null || data[k] === '') && delete data[k]);
  return { ok: !missing.length, missing, data };
}
export function parseEvent(text, from) {
  const raw = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*\**([A-Za-z ]{2,14})\**\s*[:\-]\s*(.+)$/);
    const k = m && KEYS[m[1].trim().toLowerCase()];
    if (k) raw[k] = m[2].trim().replace(/\*/g, '');
  }
  const word = (raw.cat || '').toLowerCase().split(/[^a-z]+/).find((w) => CAT_WORDS[w]);
  return finish({ d: parseDate(raw.date), n: raw.n, c: CAT_WORDS[word] || 'k', v: raw.v, p: raw.p || 'Free Entry', t: raw.t || 'Time TBA', org: raw.org, det: raw.det, u: /^https?:\/\//i.test(raw.u || '') ? raw.u : undefined, phone: raw.phone || (from ? '+' + from : undefined) });
}
export const TEMPLATE = `Send your event like this and we'll review it 🙌

Event: 
Date: 25 Dec 2026
Time: 7:00 pm
Venue: 
Category: Music / Comedy / Arts / Community / Sports / Expo / Family
Price: Free
Organiser: 
Link: (optional)
Details: (optional)`;
