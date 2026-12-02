import { sb } from './db.js';
import { matchesImageType } from './image.js';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export async function fetchMedia(id) {
  const t = process.env.WHATSAPP_TOKEN; if (!t || !id) return null;
  const H = { Authorization: `Bearer ${t}` };
  const meta = await fetch(`https://graph.facebook.com/v21.0/${id}`, { headers: H }).then((r) => r.json()).catch(() => null);
  const ext = meta && EXT[meta.mime_type];
  if (!ext || !meta.url || meta.file_size > 5e6) return null;
  const r = await fetch(meta.url, { headers: H }); if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 5e6 || !matchesImageType(buf, meta.mime_type)) return null;
  const path = `wa/${Date.now()}-${id}.${ext}`;
  const { error } = await sb().storage.from('posters').upload(path, buf, { contentType: meta.mime_type });
  if (error) { console.error('upload', error.message); return null; }
  return { url: sb().storage.from('posters').getPublicUrl(path).data.publicUrl, b64: buf.toString('base64'), type: meta.mime_type };
}
