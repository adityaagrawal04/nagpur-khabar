const call = async (payload) => {
  const { WHATSAPP_TOKEN: t, WHATSAPP_PHONE_NUMBER_ID: id } = process.env;
  if (!t || !id) return { ok: false, error: 'not configured' };
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${id}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, error: j.error?.message || r.status }; }
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
};
// Free-form text: WhatsApp only delivers it within 24h of the person's last message.
export const sendText = async (to, body) => (to ? (await call({ to, type: 'text', text: { body } })).ok : false);
export const cleanParam = (s) => String(s ?? '').replace(/[\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 60) || '-';
// Template: allowed any time, but must be pre-approved in Meta.
export const sendTemplate = (to, name, params, lang = process.env.WHATSAPP_TEMPLATE_LANG || 'en') =>
  call({ to, type: 'template', template: { name, language: { code: lang }, components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: cleanParam(p) })) }] } });
