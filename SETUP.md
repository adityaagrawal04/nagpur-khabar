# Nagpur Khabar: shared database + WhatsApp intake

## 0. Do this first (security)
- `server.py` in your public repo contains an admin email and passkey. Treat that passkey as leaked: change it anywhere you reused it.
- Delete `server.py` from the repo (it isn't used by the site). The old values stay in git history, which is why you pick NEW values below.

## 1. Supabase (10 min)
1. supabase.com > New project.
2. SQL Editor: run `supabase/schema.sql`, then `supabase/seed.sql` (loads your 42 current events). Re-run `supabase/schema.sql` after code updates that add database functions or tables; admin login requires the `admin_login_attempts` table and `consume_admin_login_attempt` function.
3. Project Settings > API: copy the Project URL and the **service_role** key (secret; never put it in index.html).

## 2. Add the files to your repo
Copy these into the repo root: `api/`, `package.json`, `nk-cloud.js`, `.gitignore`, `apply_patch.py`.
Then run `python3 apply_patch.py` (edits index.html, removes the browser-side admin hashes), commit and push.

## 3. Vercel environment variables
Project > Settings > Environment Variables: add everything from `.env.example` (new admin email/password, a long random `ADMIN_TOKEN_SECRET`). Redeploy.
Check: `https://nagpurkhabar.in/api/events` should list your events as JSON.
Domain stays on GoDaddy pointing at Vercel, as it is now. If the site was served from GitHub Pages (the repo has a CNAME file), make sure Vercel is the one serving the domain.

## 4. WhatsApp Cloud API
1. developers.facebook.com > Create app (Business) > add WhatsApp. Use a dedicated number for Nagpur Khabar (a number already on the normal WhatsApp app must be migrated first).
2. Copy Phone number ID, create a permanent System User token, copy the App secret into the env vars.
3. WhatsApp > Configuration > Webhook: Callback URL `https://nagpurkhabar.in/api/whatsapp`, Verify token = your `WHATSAPP_VERIFY_TOKEN`. Subscribe to **messages**.
4. Message your number "hi": you get the template back. Send a filled template: it appears in Admin Desk > Submissions Queue, and the sender gets a confirmation.

## 5. Poster and free-text intake (recommended)
Add `GEMINI_API_KEY` (aistudio.google.com, free tier available) **or** `ANTHROPIC_API_KEY` (console.anthropic.com) in Vercel. Then people can simply forward a poster and/or a normal message ("Jazz night 12 Dec 8pm Zero Mile Cafe, free entry") and it is read into the review queue. Without either key, only the `Event:/Date:/Venue:` template works. Posters are saved to Supabase Storage (bucket `posters`, created by schema.sql).

## 6. After-event stats on WhatsApp & Admin Desk Analytics
Pages count views, WhatsApp shares, other shares/downloads and ticket clicks per event.
- You can inspect all live metrics inside **Admin Desk > Analytics** (and inline on Published Events).
- The day after the event (10:00 IST, daily job in `vercel.json`) each WhatsApp submitter gets their numbers.
Business-initiated messages need an approved template. In Meta > WhatsApp > Message templates create one named `event_stats` (category Utility, language English):

    Hi {{1}}! Thanks for listing {{2}} on Nagpur Khabar. Hope it went great! 🎉
    Here is how your listing performed:
    • Event page views: {{3}}
    • WhatsApp shares: {{4}}
    • Other shares and downloads: {{5}}
    Next time, just send your poster and details to this number and we'll list it. Have a lovely week!

Sample values for review: Aditya, Morning Lake Walk, 11, 2, 0. Set `WHATSAPP_STATS_TEMPLATE=event_stats` (and `WHATSAPP_TEMPLATE_LANG=en_US` if Meta created it as English US) and a random `CRON_SECRET`. Test the job any time: `curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://nagpurkhabar.in/api/cron/stats`.
Stats go only to people who submitted through WhatsApp (they started the chat). Web-form submitters can opt in by messaging the number.
Shared links look like `nagpurkhabar.in/?e=<event-key>` and open that event directly.

## Behaviour and limits
- Approve in the Admin Desk: event goes live for everyone and the sender gets a WhatsApp message. WhatsApp only allows free-form messages within 24 hours of the sender's last message; later notifications need a Meta-approved template.
- WhatsApp Channels have no posting API: keep using the Admin Desk "WhatsApp Broadcast" copy button.
- View and share counts are indicative (a determined person can inflate them). Admins' own views and bots are skipped.
- Food and Places CMS changes sync to Supabase (`directory_items`) so all visitors see updates immediately.
- Posters uploaded as files are compressed client-side and stored inside the event/directory record; keep external poster URLs or compressed files under ~700 KB.
