import { sb, json } from '../_lib/db.js';
import { sendTemplate, sendText } from '../_lib/wa.js';
import { istToday } from '../_lib/key.js';
// Runs daily (see vercel.json). Sends each WhatsApp submitter their stats the day after their event.
export async function GET(request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return json({ error: 'unauthorized' }, 401);
  const { data: owners } = await sb().from('event_owners').select('*').is('stats_sent_at', null).lt('event_date', istToday()).lt('attempts', 5).limit(50);
  let sent = 0, failed = 0;
  for (const o of owners || []) {
    const { data: s } = await sb().from('event_stats').select('*').eq('k', o.k).maybeSingle();
    const st = s || { views: 0, wa_shares: 0, other_shares: 0 };
    const tpl = process.env.WHATSAPP_STATS_TEMPLATE;
    let ok = false;
    if (tpl) ok = (await sendTemplate(o.wa_to, tpl, [o.org || 'there', o.event_name, st.views, st.wa_shares, st.other_shares])).ok;
    else ok = await sendText(o.wa_to, `Thanks for listing ${o.event_name} on Nagpur Khabar! 🎉\n📊 Page views: ${st.views}\n💬 WhatsApp shares: ${st.wa_shares}\n🔗 Other shares: ${st.other_shares}`);
    if (ok) { sent++; await sb().from('event_owners').update({ stats_sent_at: new Date().toISOString() }).eq('k', o.k); }
    else { failed++; await sb().from('event_owners').update({ attempts: o.attempts + 1 }).eq('k', o.k); }
  }
  return json({ sent, failed });
}
