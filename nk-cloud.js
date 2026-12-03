function formatDateDMY(d) {
  if (!d) return '';
  const m = String(d).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return d;
}
/* Nagpur Khabar cloud layer: shared events, directory (Food & Places), review queue, analytics & real admin login.
   Loaded after the main page script; overrides its localStorage-only functions. */
(() => {
  const NK = { queue: [], loaded: false, dirLoaded: false, handled: new Set(), stats: {}, owners: {} };
  const tokenKey = 'nk_token';
  const getToken = () => {
    const t = sessionStorage.getItem(tokenKey) || localStorage.getItem(tokenKey);
    if (!t) return null;
    try { if (JSON.parse(atob(t.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).exp < Date.now()) throw 0; return t; }
    catch { sessionStorage.removeItem(tokenKey); localStorage.removeItem(tokenKey); return null; }
  };
  const api = async (path, opts = {}) => {
    const t = getToken();
    const r = await fetch('/api' + path, { ...opts, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) } });
    if (r.status === 401 && t) { sessionStorage.removeItem(tokenKey); localStorage.removeItem(tokenKey); updateNavAdminStatus(); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Request failed');
    return j;
  };
  const toast = (m) => (typeof triggerToast === 'function' ? triggerToast(m) : console.log(m));

  const updateSchemaJsonLd = () => {
    const el = document.getElementById('nkSchemaJsonLd');
    if (!el) return;
    try {
      const doc = JSON.parse(el.textContent);
      const listNode = Array.isArray(doc['@graph']) && doc['@graph'].find((x) => x['@type'] === 'ItemList');
      if (!listNode) return;
      const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
      const upcoming = EV.filter((e) => e.d >= today).slice(0, 5);
      if (!upcoming.length) return;
      const toTime = (t) => {
        const m = String(t || '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
        if (!m) return { h: 18, min: 0 };
        let h = parseInt(m[1], 10) % 12;
        if (m[3].toLowerCase() === 'pm') h += 12;
        return { h, min: parseInt(m[2] || '0', 10) };
      };
      const isoAt = (d, h, min) => `${d}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00+05:30`;
      const parsePrice = (p) => {
        const s = String(p || '').toLowerCase();
        if (!s || s.includes('free')) return '0';
        const m = s.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
        return m ? m[0] : '0';
      };
      listNode.itemListElement = upcoming.map((e, i) => {
        const { h, min } = toTime(e.t);
        const endH = Math.min(23, h + 2);
        const evUrl = e.k ? `https://nagpurkhabar.in/?e=${e.k}` : 'https://nagpurkhabar.in/';
        const img = e.poster && /^https?:\/\//i.test(e.poster) ? e.poster : 'https://nagpurkhabar.in/logo.png';
        return {
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'Event',
            name: e.n,
            url: evUrl,
            startDate: isoAt(e.d, h, min),
            endDate: isoAt(e.d, endH, min),
            eventStatus: 'https://schema.org/EventScheduled',
            eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
            location: {
              '@type': 'Place',
              name: e.v,
              address: { '@type': 'PostalAddress', addressLocality: 'Nagpur', addressRegion: 'Maharashtra', addressCountry: 'IN' }
            },
            image: [img],
            description: e.det || `${e.n} at ${e.v}, Nagpur.`,
            performer: { '@type': 'PerformingGroup', name: e.org || e.n },
            offers: {
              '@type': 'Offer',
              url: e.u && /^https?:\/\//i.test(e.u) ? e.u : evUrl,
              price: parsePrice(e.p),
              priceCurrency: 'INR',
              availability: 'https://schema.org/InStock',
              validFrom: `${today}T00:00:00+05:30`
            },
            organizer: { '@type': 'Organization', name: e.org || 'Nagpur Khabar', url: evUrl }
          }
        };
      });
      el.textContent = JSON.stringify(doc);
    } catch {}
  };

  // 1. Public events & directory (Food / Places) come from the shared database.
  async function loadEvents() {
    try {
      const list = await api('/events');
      if (Array.isArray(list)) {
        NK.loaded = true;
        if (list.length) {
          const defaultPosters = new Map(DEFAULT_EVENTS.filter((e) => e.poster).map((e) => [e.k, e.poster]));
          const sharedEvents = list.map((e) => e.poster || !defaultPosters.has(e.k) ? e : { ...e, poster: defaultPosters.get(e.k) });
          const curatedFallbackKeys = [
            '2026-12-05-13th-wine-food-festival',
            '2026-12-06-community-run-grounds-for-play'
          ];
          for (const key of curatedFallbackKeys) {
            const fallbackEvent = DEFAULT_EVENTS.find((e) => e.k === key);
            if (fallbackEvent && !sharedEvents.some((e) => e.k === fallbackEvent.k)) sharedEvents.push(fallbackEvent);
          }
          const isSame = EV.length === sharedEvents.length && EV.every((e, idx) => e.n === sharedEvents[idx].n && e.d === sharedEvents[idx].d && e.v === sharedEvents[idx].v && e.u === sharedEvents[idx].u && e.p === sharedEvents[idx].p && e.poster === sharedEvents[idx].poster);
          if (!isSame) {
            EV.length = 0; EV.push(...sharedEvents); EV.sort((a, b) => a.d.localeCompare(b.d));
            recalculateMonths(); renderEvents(); renderStats(); updateQueueBadge(); updateSchemaJsonLd();
            if (getToken() && typeof renderAdminList === 'function') renderAdminList($('adminFilterInput') ? $('adminFilterInput').value : '');
          } else {
            updateQueueBadge(); updateSchemaJsonLd();
          }
        }
      }
    } catch (e) { console.warn('Cloud events unavailable, using built-in list', e); }
  }

  async function loadDirectory() {
    try {
      const d = await api('/directory');
      if (d && typeof d === 'object') {
        NK.dirLoaded = true;
        let changed = false;
        if (Array.isArray(d.food) && d.food.length) {
          const isSameFood = FD.length === d.food.length && FD.every((f, idx) => f.n === d.food[idx].n && f.a === d.food[idx].a);
          if (!isSameFood) {
            FD.length = 0; FD.push(...d.food); changed = true;
            if (typeof renderDirectory === 'function') renderDirectory('fl', FD, typeof foodFilter !== 'undefined' ? foodFilter : '');
          }
        }
        if (Array.isArray(d.places) && d.places.length) {
          const isSamePlaces = PL.length === d.places.length && PL.every((p, idx) => p.n === d.places[idx].n && p.a === d.places[idx].a);
          if (!isSamePlaces) {
            PL.length = 0; PL.push(...d.places); changed = true;
            if (typeof renderDirectory === 'function') renderDirectory('pl', PL, typeof placeFilter !== 'undefined' ? placeFilter : '');
          }
        }
        if (changed) {
          renderStats(); updateQueueBadge();
          if (getToken() && typeof renderAdminFoodList === 'function') renderAdminFoodList($('adminFoodFilterInput') ? $('adminFoodFilterInput').value : '');
          if (getToken() && typeof renderAdminPlacesList === 'function') renderAdminPlacesList($('adminPlacesFilterInput') ? $('adminPlacesFilterInput').value : '');
        }
      }
    } catch (e) { console.warn('Cloud directory unavailable, using built-in list', e); }
  }

  // 2. Admin changes (events, food, places) are saved to the database.
  let syncT, dirSyncT = {};
  const syncNow = () => api('/admin/events', { method: 'PUT', body: JSON.stringify({ events: EV }) });
  const _save = saveEventsToStorage;
  saveEventsToStorage = function () {
    _save();
    if (!getToken() || !NK.loaded) return;
    clearTimeout(syncT);
    syncT = setTimeout(() => syncNow().then(loadEvents).catch((e) => toast('Could not save to the cloud: ' + e.message)), 500);
  };

  const syncDir = (kind, list) => api('/directory', { method: 'PUT', body: JSON.stringify({ kind, items: list }) });
  const wrapDirSave = (origFn, kind, getList) => function () {
    origFn();
    if (!getToken() || !NK.dirLoaded) return;
    clearTimeout(dirSyncT[kind]);
    dirSyncT[kind] = setTimeout(() => syncDir(kind, getList()).catch((e) => toast(`Could not save ${kind}: ` + e.message)), 500);
  };
  if (typeof saveFoodToStorage === 'function') saveFoodToStorage = wrapDirSave(saveFoodToStorage, 'food', () => FD);
  if (typeof savePlacesToStorage === 'function') savePlacesToStorage = wrapDirSave(savePlacesToStorage, 'places', () => PL);

  // 3. Review queue lives in the database + browser notification alerts for admins.
  const baseTitle = document.title;
  const knownSubIds = new Set();
  let queueInit = false;

  const updateTitleBadge = () => {
    document.title = getToken() && NK.queue.length ? `(${NK.queue.length}) Pending • ${baseTitle}` : baseTitle;
  };
  if (typeof updateQueueBadge === 'function') {
    const _uq = updateQueueBadge;
    updateQueueBadge = function () { _uq.apply(this, arguments); updateTitleBadge(); };
  }
  const updateNotifBtn = () => {
    const btn = document.getElementById('adminNotifBtn');
    if (!btn) return;
    if (!('Notification' in window)) { btn.style.display = 'none'; return; }
    const p = Notification.permission;
    btn.textContent = p === 'granted' ? '🔔 Alerts On' : p === 'denied' ? '🔕 Alerts Blocked' : '🔔 Enable Alerts';
    btn.style.borderColor = p === 'granted' ? '#25D366' : p === 'denied' ? '#ff6b6b' : 'rgba(255,255,255,0.3)';
    btn.style.color = p === 'granted' ? '#25D366' : p === 'denied' ? '#ff6b6b' : 'rgba(255,255,255,0.85)';
  };
  const notifBtn = document.getElementById('adminNotifBtn');
  if (notifBtn) {
    updateNotifBtn();
    notifBtn.onclick = async () => {
      if (!('Notification' in window)) return;
      if (Notification.permission === 'denied') return toast('Notifications blocked in browser site settings.');
      const res = await Notification.requestPermission();
      updateNotifBtn();
      if (res === 'granted') {
        toast('Browser alerts enabled for new event submissions!');
        try { new Notification('Nagpur Khabar Admin', { body: 'You will get a browser alert whenever a new event is submitted.', icon: '/logo.png', tag: 'nk-test' }); } catch {}
      }
    };
  }
  const notifyNewSub = (s) => {
    toast(`📥 New submission: ${s.n}`);
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(`🍊 New Event: ${s.n}`, {
        body: `${s.d || ''} • ${s.v || ''}${s.org ? ' • by ' + s.org : ''}`,
        icon: '/logo.png',
        tag: 'nk-sub-' + s.id
      });
      n.onclick = () => { window.focus(); if (typeof openAdminPanel === 'function') openAdminPanel(); n.close(); };
    } catch {}
  };

  async function loadQueue() {
    if (!getToken()) return;
    try {
      const list = await api('/admin/submissions');
      if (queueInit) {
        list.filter((s) => !knownSubIds.has(s.id)).forEach(notifyNewSub);
      }
      knownSubIds.clear();
      list.forEach((s) => knownSubIds.add(s.id));
      queueInit = true;
      NK.queue = list;
      updateQueueBadge();
      updateTitleBadge();
      if (typeof renderQueueList === 'function') renderQueueList();
    } catch {}
  }
  getPendingSubmissions = () => NK.queue;
  savePendingSubmissions = (list) => {
    const keep = new Set(list.map((s) => s.id));
    NK.queue.filter((s) => !keep.has(s.id) && !NK.handled.has(s.id)).forEach((s) => api('/admin/review', { method: 'POST', body: JSON.stringify({ id: s.id, action: 'done' }) }).catch(() => {}));
    NK.queue = list; updateQueueBadge();
  };

  async function publishFromQueue(id, ev) {
    const before = EV.slice();
    EV.push(ev); EV.sort((a, b) => a.d.localeCompare(b.d));
    try {
      await syncNow(); _save(); NK.handled.add(id);
      const r = await api('/admin/review', { method: 'POST', body: JSON.stringify({ id, action: 'approve', event: ev }) });
      await loadEvents();
      NK.queue = NK.queue.filter((s) => s.id !== id);
      recalculateMonths(); renderEvents(); renderStats(); renderQueueList(); renderAdminList(); updateQueueBadge(); burstConfetti();
      toast(`"${ev.n}" is live!` + (r.notified ? ' Organiser notified on WhatsApp.' : ''));
    } catch (e) {
      EV.length = 0; EV.push(...before);
      toast('Could not publish: ' + e.message);
    }
  }

  approveSubmission = async function (id) {
    const item = NK.queue.find((s) => s.id === id); if (!item) return;
    const ev = { d: item.d, n: item.n, c: item.c, v: item.v, p: item.p || 'Free Entry', t: item.t || 'Time TBA', u: item.u || undefined, pv: item.pv || (item.u ? 'Ticket Link' : undefined), det: item.det || undefined, org: item.org || undefined, phone: item.phone || undefined, promo: item.promo || undefined, discount: item.discount || undefined, poster: item.poster || undefined };
    await publishFromQueue(id, ev);
  };
  window.nkApproveEditedSubmission = async (id, ev) => publishFromQueue(id, ev);

  rejectSubmission = async function (id) {
    const item = NK.queue.find((s) => s.id === id); if (!item || !confirm(`Reject submission "${item.n}"?`)) return;
    try { NK.handled.add(id); await api('/admin/review', { method: 'POST', body: JSON.stringify({ id, action: 'reject' }) }); NK.queue = NK.queue.filter((s) => s.id !== id); renderQueueList(); updateQueueBadge(); toast('Submission rejected.'); }
    catch (e) { toast('Could not reject: ' + e.message); }
  };

  // 4. Visitors' submissions go to the database.
  window.nkSubmit = async (obj) => {
    const { id, submittedAt, ...body } = obj;
    try { return await api('/submit', { method: 'POST', body: JSON.stringify(body) }); }
    catch (e) { toast('Could not submit: ' + e.message + ' Please use "Send to WhatsApp Review".'); return null; }
  };

  // 5. Real admin login & logout (checked on the server).
  isAdminLoggedIn = () => !!getToken();
  updateNavAdminStatus();
  const _logout = adminLogout;
  adminLogout = function () {
    sessionStorage.removeItem(tokenKey); localStorage.removeItem(tokenKey);
    NK.queue = []; NK.stats = {}; NK.owners = {}; queueInit = false; knownSubIds.clear(); updateTitleBadge();
    _logout();
  };
  const form = document.getElementById('adminLoginForm');
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    const err = document.getElementById('adminLoginError');
    try {
      const j = await api('/admin/login', { method: 'POST', body: JSON.stringify({ email: document.getElementById('adminUserInput').value, password: document.getElementById('adminPassInput').value }) });
      (document.getElementById('adminRememberCheckbox').checked ? localStorage : sessionStorage).setItem(tokenKey, j.token);
      updateNavAdminStatus(); updateNotifBtn(); closeAdminLoginDialog(); await Promise.all([loadQueue(), loadAdminStats()]); openAdminPanel(); toast('Welcome, Editorial Desk!');
    } catch (x) { if (err) { err.textContent = 'Invalid credentials.'; err.style.display = 'block'; } }
  };

  // 6. Analytics dashboard in Admin Desk + inline stats on published events.
  function renderAdminStatsList(filterQuery = '') {
    const listEl = document.getElementById('adminStatsList');
    const sumEl = document.getElementById('statsSummaryRow');
    if (!listEl || !sumEl) return;
    const rows = EV.map((ev) => {
      const s = (ev.k && NK.stats[ev.k]) || { views: 0, wa_shares: 0, other_shares: 0, ticket_clicks: 0 };
      const owner = ev.k && NK.owners[ev.k];
      return { ev, ...s, owner };
    });
    const tot = rows.reduce((a, r) => ({
      views: a.views + (r.views || 0),
      wa: a.wa + (r.wa_shares || 0),
      other: a.other + (r.other_shares || 0),
      ticket: a.ticket + (r.ticket_clicks || 0)
    }), { views: 0, wa: 0, other: 0, ticket: 0 });
    const card = (label, val, color) => `<div style="background:rgba(255,255,255,0.04);border:1.5px solid rgba(255,255,255,0.12);border-radius:10px;padding:10px 12px;"><div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;">${label}</div><div style="font-size:22px;font-weight:800;color:${color};margin-top:2px;">${val}</div></div>`;
    sumEl.innerHTML = card('👁 Views', tot.views, 'var(--l)') + card('💬 WA Shares', tot.wa, '#25D366') + card('🔗 Other Shares', tot.other, 'var(--y)') + card('🎟 Ticket Clicks', tot.ticket, 'var(--c)');

    const q = String(filterQuery || '').toLowerCase().trim();
    const filtered = rows
      .filter((r) => !q || (r.ev.n + ' ' + r.ev.v + ' ' + r.ev.d).toLowerCase().includes(q))
      .sort((a, b) => (b.views - a.views) || (b.wa_shares - a.wa_shares) || a.ev.d.localeCompare(b.ev.d));

    if (!filtered.length) {
      listEl.innerHTML = '<p style="padding:20px;text-align:center;color:var(--muted)">No events match your filter.</p>';
      return;
    }
    listEl.innerHTML = filtered.map((r) => {
      const waNote = r.owner
        ? (r.owner.stats_sent_at ? '<span style="color:#25D366;font-size:11px;">• ✅ WA wrap-up sent</span>' : '<span style="color:var(--y);font-size:11px;">• ⏳ WA wrap-up scheduled</span>')
        : '';
      return `<div class="ar" style="align-items:center;">
        <div class="ar-info">
          <div class="ar-title">${esc(r.ev.n)} ${waNote}</div>
          <div class="ar-sub">📅 ${esc(formatDateDMY(r.ev.d))} • 📍 ${esc(r.ev.v)}</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12.5px;font-weight:700;">
          <span title="Event Page Views">👁 ${r.views}</span>
          <span title="WhatsApp Shares" style="color:#25D366;">💬 ${r.wa_shares}</span>
          <span title="Copies & Flyer Downloads" style="color:var(--y);">🔗 ${r.other_shares}</span>
          <span title="Ticket Clicks" style="color:var(--c);">🎟 ${r.ticket_clicks}</span>
        </div>
      </div>`;
    }).join('');
  }

  async function loadAdminStats() {
    if (!getToken()) return;
    try {
      const res = await api('/admin/stats');
      NK.stats = Object.fromEntries((res.stats || []).map((s) => [s.k, s]));
      NK.owners = res.owners || {};
      const inp = document.getElementById('adminStatsFilterInput');
      renderAdminStatsList(inp ? inp.value : '');
      if (typeof renderAdminList === 'function') renderAdminList($('adminFilterInput') ? $('adminFilterInput').value : '');
    } catch {}
  }
  window.nkLoadStats = loadAdminStats;
  const statsInp = document.getElementById('adminStatsFilterInput');
  if (statsInp) statsInp.oninput = (e) => renderAdminStatsList(e.target.value);
  const refreshStatsBtn = document.getElementById('refreshStatsBtn');
  if (refreshStatsBtn) refreshStatsBtn.onclick = () => loadAdminStats().then(() => toast('Analytics refreshed!'));

  if (typeof renderAdminList === 'function') {
    const _renderAdmin = renderAdminList;
    renderAdminList = function (filterQuery = '') {
      _renderAdmin.apply(this, arguments);
      const listEl = document.getElementById('adminList');
      if (!listEl) return;
      const q = String(filterQuery || '').toLowerCase();
      let filtered = EV.filter((e) => (e.n + ' ' + e.v + ' ' + e.d).toLowerCase().includes(q));
      if (typeof sortEventsForAdmin === 'function') filtered = sortEventsForAdmin(filtered);
      listEl.querySelectorAll('.ar').forEach((row, i) => {
        const ev = filtered[i];
        const s = ev?.k && NK.stats[ev.k];
        if (!s) return;
        const sub = row.querySelector('.ar-sub');
        if (sub && !row.querySelector('.nk-inline-stat')) {
          const span = document.createElement('span');
          span.className = 'nk-inline-stat';
          span.style.cssText = 'margin-left:8px;color:var(--l);font-weight:700;';
          span.textContent = `• 👁 ${s.views} • 💬 ${s.wa_shares} • 🎟 ${s.ticket_clicks}`;
          sub.appendChild(span);
        }
      });
    };
  }

  // 7. Stats: page views, WhatsApp shares, other shares, ticket clicks.
  const ping = (k, t) => {
    if (!k || getToken() || navigator.webdriver || /bot|crawl|spider|preview/i.test(navigator.userAgent)) return;
    const body = JSON.stringify({ k, t });
    try { navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' })); } catch { fetch('/api/track', { method: 'POST', body, keepalive: true }).catch(() => {}); }
  };
  let cur = null;
  const _open = openEventDetails;
  openEventDetails = function (e) {
    const r = _open.apply(this, arguments);
    cur = e;
    const seen = 'nk_v_' + (e && e.k);
    if (e && e.k && !sessionStorage.getItem(seen)) { sessionStorage.setItem(seen, '1'); ping(e.k, 'view'); }
    return r;
  };
  const kOf = () => ((typeof activeShareEvent !== 'undefined' && activeShareEvent && activeShareEvent.k) || (cur && cur.k));
  document.addEventListener('click', (e) => {
    const id = e.target.closest('[id]')?.id;
    if (id === 'shareWhatsAppWebBtn') ping(kOf(), 'wa');
    else if (id === 'shareCopyTextBtn' || id === 'shareDownloadImgBtn' || id === 'shareNativeBtn') ping(kOf(), 'other');
    else if (id === 'detRegisterBtn') ping(cur && cur.k, 'ticket');
  }, true);
  // Shared links carry the event key so they open the event directly (and count as a view).
  if (typeof createEventShareText === 'function') {
    const _txt = createEventShareText;
    createEventShareText = (ev) => _txt(ev) + (ev && ev.k ? '\n🔗 https://nagpurkhabar.in/?e=' + ev.k : '');
  }
  const openLinked = () => {
    const hashKey = new URLSearchParams(location.hash.replace(/^#/, '')).get('event');
    const queryKey = new URLSearchParams(location.search).get('e');
    const k = hashKey || queryKey;
    if (!k) return;
    const ev = EV.find((x) => x.k === k);
    if (ev) openEventDetails(ev, null);
  };
  loadEvents().then(openLinked);
  loadDirectory();
  loadQueue();
  loadAdminStats();
  setInterval(loadQueue, 20000);
})();
