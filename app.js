/* Avantikaar business app – front end v1.4 (no build step) */
(function () {
  'use strict';
  const APP_VERSION = '1.4';

  /* ---------------- storage & state ---------------- */
  const LS = {
    get: function (k, d) { try { const v = localStorage.getItem('avk_' + k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('avk_' + k, v); } catch (e) { } },
    del: function (k) { try { localStorage.removeItem('avk_' + k); } catch (e) { } }
  };
  const EMPTY = { version: '', settings: {}, lists: { types: [], sizes: [], channels: [], colours: [] }, wholesalers: [], customers: [], stock: [],
    dashboard: null, sales: [], purchases: [], designs: [] };
  const S = Object.assign({ loaded: false, fetchedAt: 0 }, EMPTY);
  let SELL = newSell();
  let BUY = newBuy();
  let currentRoute = '';
  const $view = document.getElementById('view');
  const OPENING = 'Opening stock';
  const READONLY_ROUTES = { home: 1, stock: 1, sales: 1, purchases: 1, customers: 1, wholesalers: 1, more: 1 };

  function newSell() {
    return { items: [], custMode: 'search', customer: null, newCust: { name: '', phone: '', address: '', city: '', state: 'Maharashtra', pin: '' },
      bill: { date: today(), order_type: 'Offline', channel: '', delivery: '', courier_cost: '', payment: 'Prepaid', courier: '', tracking: '', notes: '' } };
  }
  function newGroup(prev) { return { type: prev ? prev.type : '', design: '', colour: '', rate: prev ? prev.rate : '', suggested_price: prev ? prev.suggested_price : '', finish: prev ? prev.finish : '', description: '', sizes: {}, photo: null }; }
  function newBuy() {
    return { bill: { bill_no: '', date: today(), wholesaler: '', gst: '', shipping: '', other: '', paid: '', invoice_pieces: '', notes: '' },
      groups: [newGroup()], file: null };
  }

  /* ---------------- helpers ---------------- */
  function today() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { const n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/[₹,\s]/g, '')); return isNaN(n) ? 0 : n; }
  function inr(v, dec) { const n = Number(v || 0); return (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }); }
  function fdate(d) { if (!d) return ''; const p = String(d).split('-'); if (p.length < 3) return d; const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(p[1], 10) - 1]; return p[2] + '-' + m + '-' + p[0].slice(2); }
  function fmonth(m) { const p = String(m).split('-'); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(p[1], 10) - 1] + ' ' + p[0]; }
  function normPhone(p) { let d = String(p || '').replace(/\D/g, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = d.slice(1); return d; }
  function typeCode(type) { const t = S.lists.types.find(function (x) { return x.type === type; }); return t ? t.code : 'OT'; }
  function pad4(n) { const s2 = String(parseInt(n, 10) || 0); return ('0000' + s2).slice(-Math.max(4, s2.length)); }
  function colourCode(name) { const c = (S.lists.colours || []).find(function (x) { return x.colour === name; }); return c ? c.code : ''; }
  function skuFor(type, design, colour, size) { return typeCode(type) + '-' + pad4(design) + '-' + (colourCode(colour) || '??') + '-' + String(size || '').toUpperCase().replace(/\s+/g, ''); }
  function designOf(no) { if (!parseInt(no, 10)) return null; const k = pad4(no); return (S.designs || []).find(function (d) { return d.design_no === k; }) || null; }
  /** Next free design number: highest number used in designs, stock and the purchase form + 1. */
  function nextDesignNo(extra) {
    let m = 0;
    (S.designs || []).forEach(function (d) { m = Math.max(m, parseInt(d.design_no, 10) || 0); });
    S.stock.forEach(function (st) { m = Math.max(m, parseInt(st.design, 10) || 0); });
    (extra || []).forEach(function (n) { m = Math.max(m, parseInt(n, 10) || 0); });
    return m + 1;
  }
  function photoOf(st) { if (!st) return ''; if (st.photo) return st.photo; const d = designOf(st.design); return d ? d.photo : ''; }
  function thumb(url, cls) { return url ? '<img class="thumb ' + (cls || '') + '" loading="lazy" src="' + esc(url) + '" alt="" onerror="this.classList.add(\'noimg\');this.removeAttribute(\'src\')">' : '<span class="thumb noimg ' + (cls || '') + '"></span>'; }
  /** "Short Kurti · Maroon · XL" */
  function itemLabel(st) { st = st || {}; return [st.type, st.colour, st.size].filter(Boolean).join(' · '); }
  /** Search words: a number finds that design (12 → 0012), a size finds that exact size (XL ≠ XXL), anything else is matched as text. */
  function matchWords(st, q) {
    const words2 = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const sizes = {}; S.lists.sizes.forEach(function (z) { sizes[String(z).toLowerCase()] = true; });
    const hay = (st.code + ' ' + st.type + ' ' + (st.colour || '') + ' ' + (st.name || '')).toLowerCase();
    return words2.every(function (w) {
      if (/^\d+$/.test(w) && st.design) return parseInt(st.design, 10) === parseInt(w, 10);
      if (sizes[w]) return String(st.size).toLowerCase() === w;
      return hay.indexOf(w) >= 0 || String(st.size).toLowerCase() === w;
    });
  }
  function sizeRank(z) { const i = S.lists.sizes.indexOf(z); return i < 0 ? 99 : i; }
  function designKey(code) { const p = String(code || '').split('-'); return p.length === 4 ? p[0] + '-' + p[1] : ''; }
  function stockOf(code) { code = String(code || '').trim().toUpperCase().replace(/^\*|\*$/g, ''); return S.stock.find(function (s) { return s.code === code; }); }
  function badge(status) { return status === 'OK' ? '<span class="badge green">OK</span>' : status === 'Low' ? '<span class="badge amber">Low</span>' : '<span class="badge red">' + esc(status) + '</span>'; }
  function opts(list, sel, placeholder) {
    return (placeholder !== undefined ? '<option value="">' + esc(placeholder) + '</option>' : '') +
      list.map(function (v) { const val = typeof v === 'object' ? v.value : v; const lab = typeof v === 'object' ? v.label : v; return '<option value="' + esc(val) + '"' + (String(val) === String(sel) ? ' selected' : '') + '>' + esc(lab) + '</option>'; }).join('');
  }
  function gstOn(date) { const s = S.settings; if (s.gst_registered !== 'Yes') return false; if (!s.gst_date || !date) return true; return String(date) >= String(s.gst_date); }
  function val(id) { const e = document.getElementById(id); return e ? e.value : ''; }
  function rid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

  function words(n) {
    n = Math.round(n);
    if (n <= 0) return '';
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    function two(x) { return x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''); }
    const parts = [];
    const cr = Math.floor(n / 10000000); n %= 10000000;
    const lk = Math.floor(n / 100000); n %= 100000;
    const th = Math.floor(n / 1000); n %= 1000;
    const hu = Math.floor(n / 100); n %= 100;
    if (cr) parts.push(two(cr) + ' Crore');
    if (lk) parts.push(two(lk) + ' Lakh');
    if (th) parts.push(two(th) + ' Thousand');
    if (hu) parts.push(a[hu] + ' Hundred');
    if (n) parts.push(two(n));
    return parts.join(' ') + ' Rupees only';
  }

  /* ---------------- feedback: toast, loaders, modal ---------------- */
  function toast(msg, err) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, err ? 4500 : 2500);
  }
  let barCount = 0;
  function bar(on) { barCount = Math.max(0, barCount + (on ? 1 : -1)); document.getElementById('topprogress').hidden = barCount === 0; }
  function block(on) { document.getElementById('loading').hidden = !on; }
  function modal(html) { document.getElementById('modalCard').innerHTML = html; document.getElementById('modal').hidden = false; }
  function closeModal() { document.getElementById('modal').hidden = true; document.getElementById('modalCard').innerHTML = ''; }
  document.getElementById('modal').addEventListener('click', function (e) { if (e.target.id === 'modal' && !document.querySelector('#modalCard .busy')) { stopScanner(); closeModal(); if (currentRoute === 'sell' && typeof renderSell === 'function') renderSell(); } });
  function confirmBox(msg, okText, cb) {
    modal('<h3>Please confirm</h3><p>' + esc(msg) + '</p><div class="btn-row"><button class="btn light" id="cNo">Cancel</button><button class="btn danger" id="cYes">' + esc(okText || 'Yes') + '</button></div>');
    document.getElementById('cNo').onclick = closeModal;
    document.getElementById('cYes').onclick = function () { cb(document.getElementById('cYes')); };
  }
  function vibrate() { try { navigator.vibrate && navigator.vibrate(80); } catch (e) { } }

  /** Runs an async action with the button locked ("Saving…") and the screen blocked, so it can't be tapped twice. */
  async function busyBtn(btn, label, fn) {
    if (!btn || btn.classList.contains('busy')) return;
    const old = btn.innerHTML;
    btn.classList.add('busy'); btn.disabled = true; btn.innerHTML = esc(label || 'Saving…');
    block(true);
    try { return await fn(); }
    catch (e) { toast(e.message || String(e), true); }
    finally { block(false); if (document.body.contains(btn)) { btn.classList.remove('busy'); btn.disabled = false; btn.innerHTML = old; } }
  }

  /* ---------------- API ---------------- */
  async function api(action, data, mode) {
    const url = LS.get('api', '');
    if (!url) throw new Error('App is not connected yet');
    if (mode === 'bar') bar(true);
    try {
      const body = { pin: LS.get('pin', ''), user: LS.get('user', ''), action: action, data: data || {} };
      if (mode === 'write') body.request_id = rid();
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || 'Something went wrong');
      return j.data;
    } finally { if (mode === 'bar') bar(false); }
  }
  function applyData(d) {
    Object.keys(EMPTY).forEach(function (k) { S[k] = d[k] !== undefined ? d[k] : EMPTY[k]; });
    S.loaded = true;
  }
  let refreshing = null;
  /** Fetches everything in one call (fast, cached on Google's side) and stores it on the phone. */
  function refresh() {
    if (refreshing) return refreshing;
    refreshing = api('all', {}, 'bar').then(function (d) {
      const str = JSON.stringify(d);
      const changed = str !== LS.get('cache2', '');
      applyData(d); S.fetchedAt = Date.now();
      LS.set('cache2', str);
      return changed;
    }).finally(function () { refreshing = null; });
    return refreshing;
  }
  function loadCache() {
    const c = LS.get('cache2', '');
    if (c) { try { applyData(JSON.parse(c)); return true; } catch (e) { } }
    return false;
  }

  /* ---------------- router ---------------- */
  const routes = {};
  function route(name, title, fn, tab) { routes[name] = { title: title, fn: fn, tab: tab || name }; }
  function parseHash() { const hash = location.hash.replace(/^#\//, '') || 'home'; const parts = hash.split('/'); return { name: parts[0], args: parts.slice(1) }; }
  async function render() {
    stopScanner();
    const h = parseHash();
    if (!LS.get('api', '') || !LS.get('pin', '') || h.name === 'setup') { show('setup', []); return; }
    if (!S.loaded && !loadCache()) {
      $view.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
      setNav(routes[h.name] ? routes[h.name].tab : 'home');
      try { await refresh(); } catch (e) { $view.innerHTML = errorCard(e); return; }
    }
    show(routes[h.name] ? h.name : 'home', h.args);
    if (Date.now() - S.fetchedAt > 15000) {
      const routeAtStart = location.hash;
      refresh().then(function (changed) {
        const cur = parseHash();
        if (changed && location.hash === routeAtStart && READONLY_ROUTES[cur.name] && document.getElementById('modal').hidden) show(cur.name, cur.args);
      }).catch(function (e) { toast('Offline – showing saved data', true); });
    }
  }
  function setNav(tab) { document.querySelectorAll('#nav a').forEach(function (a) { a.classList.toggle('active', a.dataset.tab === tab); }); }
  function show(name, args) {
    const r = routes[name] || routes.home;
    currentRoute = name;
    document.getElementById('pageTitle').textContent = r.title;
    setNav(r.tab);
    document.getElementById('backBtn').hidden = ['home', 'sell', 'stock', 'buy', 'more', 'setup'].indexOf(name) >= 0;
    document.getElementById('nav').style.display = name === 'setup' ? 'none' : '';
    window.scrollTo(0, 0);
    try { const p = r.fn.apply(null, args || []); if (p && p.catch) p.catch(function (e) { $view.innerHTML = errorCard(e); }); }
    catch (e) { $view.innerHTML = errorCard(e); }
  }
  function errorCard(e) {
    const msg = String(e.message || e);
    const hint = /Unknown action/.test(msg) ? '<p class="small">The app is connected to an old backend link. Tap <b>Connection settings</b> and paste the latest Web app URL from Apps Script → Deploy → Manage deployments.</p>' : '';
    return '<div class="card"><h3>Could not load</h3><p class="muted">' + esc(msg) + '</p>' + hint + '<button class="btn" onclick="location.reload()">Try again</button> <a class="btn light" href="#/setup">Connection settings</a></div>';
  }
  function verBanner() {
    if (!S.version || S.version === APP_VERSION) return '';
    return '<div class="card" style="border-color:var(--red);background:var(--red-l)"><b style="color:var(--red)">Backend needs updating</b>' +
      '<p class="small" style="margin:6px 0 0">The app is v' + APP_VERSION + ' but the backend is v' + esc(S.version) + '. Some features may not work. In Apps Script: paste the new Code.gs → put your PIN on line 10 → Save → run <b>setup</b> → Deploy → Manage deployments → ✏️ → <b>New version</b> → Deploy.</p></div>';
  }
  function pctVal(v) { v = num(v); return v > 0 && v < 1 ? Math.round(v * 10000) / 100 : v; }
  // phone back button / menu while a pop-up is open: close the pop-up so it doesn't cover the next screen
  window.addEventListener('hashchange', function () { if (!document.getElementById('modal').hidden) closeModal(); render(); });
  document.querySelectorAll('#nav a').forEach(function (a) { a.addEventListener('click', function () { setNav(a.dataset.tab); }); });
  document.getElementById('backBtn').onclick = function () { history.length > 1 ? history.back() : (location.hash = '#/home'); };
  document.getElementById('refreshBtn').onclick = function () {
    const b = this; b.disabled = true;
    refresh().then(function () { toast('Up to date'); const c = parseHash(); show(c.name, c.args); }).catch(function (e) { toast(e.message, true); }).finally(function () { b.disabled = false; });
  };
  async function afterWrite() { try { await refresh(); } catch (e) { } }

  /* ================= SETUP ================= */
  route('setup', 'Connect', function () {
    $view.innerHTML = '<div class="card"><h3>Connect this phone</h3>' +
      '<p class="muted">Do this once on each phone. Use the app link and PIN from the setup guide.</p>' +
      '<label class="f">App link (Apps Script web app URL)<input id="sUrl" placeholder="https://script.google.com/macros/s/.../exec" value="' + esc(LS.get('api', '')) + '"></label>' +
      '<label class="f">PIN<input id="sPin" type="password" value="' + esc(LS.get('pin', '')) + '"></label>' +
      '<label class="f">Your name (shown as "Sold by")<input id="sUser" placeholder="e.g. Anurag" value="' + esc(LS.get('user', '')) + '"></label>' +
      '<button class="btn block big" id="sGo">Connect</button></div>';
    document.getElementById('sGo').onclick = function () {
      const url = val('sUrl').trim(), pin = val('sPin').trim(), user = val('sUser').trim();
      if (!/^https?:\/\//.test(url)) return toast('Paste the full app link starting with https://', true);
      if (!pin || !user) return toast('Enter PIN and your name', true);
      busyBtn(this, 'Connecting…', async function () {
        LS.set('api', url); LS.set('pin', pin); LS.set('user', user);
        try { await api('ping'); } catch (e) { throw new Error('Could not connect: ' + e.message); }
        LS.del('cache2'); S.loaded = false;
        await refresh();
        toast('Connected!'); location.hash = '#/home';
      });
    };
  });

  /* ================= HOME / DASHBOARD ================= */
  route('home', 'Dashboard', function () {
    const d = S.dashboard;
    if (!d) { $view.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>'; return; }
    const k = function (v, l, warn) { return '<div class="kpi' + (warn ? ' warn' : '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; };
    let html = verBanner() + '<div class="btn-row" style="margin-bottom:12px"><a class="btn big" href="#/sell">&#9783; New Sale</a><a class="btn big light" href="#/buy">&#10010; New Purchase</a></div>';
    html += '<div class="kpis">' + k(inr(d.sales), 'Sales') + k(inr(d.profit), 'Profit (' + (d.margin * 100).toFixed(1) + '%)') +
      k(d.sold, 'Pieces sold') + k(d.in_stock, 'Pieces in stock') + k(d.orders, 'Customer orders') + k(inr(d.stock_value), 'Stock value (cost)') +
      k(inr(d.invested), 'Money invested') + k(inr(d.owed), 'To pay wholesalers', d.owed > 0) + '</div>';
    html += '<div class="card"><h3>More numbers</h3><table class="t"><tbody>' +
      '<tr><td>Pieces bought</td><td class="n">' + d.bought + '</td></tr>' +
      '<tr><td>Pieces returned</td><td class="n">' + d.returned + '</td></tr>' +
      '<tr><td>Discounts given</td><td class="n">' + inr(d.discounts) + '</td></tr>' +
      '<tr><td>Delivery charges collected</td><td class="n">' + inr(d.delivery) + '</td></tr>' +
      '<tr><td>Courier paid + packing</td><td class="n">' + inr((d.courier || 0) + (d.packing || 0)) + '</td></tr>' +
      '<tr><td>Shipping net (collected − paid)</td><td class="n"' + ((d.ship_net || 0) < 0 ? ' style="color:var(--red)"' : '') + '>' + inr(d.ship_net || 0) + '</td></tr>' +
      '<tr><td>GST payable</td><td class="n">' + inr(d.gst_payable) + '</td></tr></tbody></table></div>';
    if (d.low_list.length) {
      html += '<div class="card"><h3>Restock soon <span class="badge red">' + d.low_list.length + '</span></h3><ul class="list">' +
        d.low_list.map(function (s) { return '<li onclick="location.hash=\'#/stock\'">' + thumb(photoOf(stockOf(s.code)), 'sm') + '<span class="spacer"><span class="code">' + esc(s.code) + '</span><div class="muted small">' + esc(itemLabel(s)) + '</div></span><b>' + s.in_stock + '</b>' + badge(s.status) + '</li>'; }).join('') + '</ul></div>';
    }
    html += '<div class="card"><h3>Month-wise</h3>' + (d.months.length ? '<table class="t"><thead><tr><th>Month</th><th class="n">Orders</th><th class="n">Pcs</th><th class="n">Sales</th><th class="n">Profit</th></tr></thead><tbody>' +
      d.months.map(function (m) { return '<tr><td>' + fmonth(m.month) + '</td><td class="n">' + m.orders + '</td><td class="n">' + m.pieces + '</td><td class="n">' + inr(m.sales) + '</td><td class="n">' + inr(m.profit) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">No sales yet</div>') + '</div>';
    if (d.channels.length) html += '<div class="card"><h3>By channel</h3><table class="t"><thead><tr><th>Channel</th><th class="n">Pcs</th><th class="n">Sales</th><th class="n">Profit</th></tr></thead><tbody>' +
      d.channels.map(function (c) { return '<tr><td>' + esc(c.channel) + '</td><td class="n">' + c.pieces + '</td><td class="n">' + inr(c.sales) + '</td><td class="n">' + inr(c.profit) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    $view.innerHTML = html;
  });

  /* ================= SELL ================= */
  route('sell', 'New Sale', function () { renderSell(); });

  function renderSell() {
    const b = SELL.bill;
    let html = '<div class="card"><h3>1. Items <span class="muted">' + SELL.items.length + ' pcs</span></h3>' +
      '<div class="scanbar"><input id="codeIn" placeholder="Scan or type code" autocomplete="off" autocapitalize="characters"><button class="scan-btn" id="camBtn">&#128247; Scan</button></div>' +
      '<button class="btn light block" id="pickBtn" style="margin-top:8px">&#128269; Pick from stock (with photos)</button>';
    if (SELL.items.length) {
      html += '<div style="margin-top:6px">' + SELL.items.map(function (it, i) {
        const st = stockOf(it.code) || {};
        return '<div class="cart-item with-thumb">' + thumb(photoOf(st), 'sm') + '<div><div class="t"><span class="code">' + esc(it.code) + '</span></div><div class="small">' + esc(itemLabel(st)) + '</div>' +
          '<div class="muted small">Suggested ' + inr(st.suggested_price) + ' · in stock ' + (st.in_stock !== undefined ? st.in_stock : '?') + '</div></div>' +
          '<input type="number" inputmode="decimal" class="priceIn' + (it.price === '' ? ' req-missing' : '') + '" data-i="' + i + '" value="' + esc(it.price) + '" placeholder="Price">' +
          '<button class="x-btn" data-del="' + i + '">&times;</button></div>';
      }).join('') + '</div>';
    } else html += '<div class="empty">Scan a barcode with the camera, use the USB scanner, or type the code.</div>';
    html += '</div>';

    html += '<div class="card"><h3>2. Customer</h3><div class="seg"><button data-cm="search" class="' + (SELL.custMode === 'search' ? 'on' : '') + '">Repeat customer</button><button data-cm="new" class="' + (SELL.custMode === 'new' ? 'on' : '') + '">New customer</button></div>';
    if (SELL.custMode === 'search') {
      if (SELL.customer) {
        const c = SELL.customer;
        html += '<div class="cust-card"><div class="row"><b>' + esc(c.name) + '</b><span class="spacer"></span><button class="linkbtn" id="custChange">Change</button></div>' +
          '<div class="small">' + esc(c.phone) + '</div><div class="small muted">' + esc([c.address, c.city, c.state, c.pin].filter(Boolean).join(', ') || 'No address saved') + '</div>' +
          '<div class="small muted">' + c.orders + ' orders · ' + inr(c.spent) + ' spent</div></div>';
        if (b.order_type === 'Online' && (!c.address || !c.city || !c.pin)) html += '<p class="small" style="color:var(--red)">Address missing for an online order – choose "New customer" and type the address with the same phone to update it.</p>';
      } else {
        html += '<div class="suggest"><input id="custSearch" placeholder="Type name or phone to search" autocomplete="off"><div class="suggest-list" id="custList" hidden></div></div>' +
          '<p class="muted small">' + S.customers.length + ' customers saved</p>';
      }
    } else {
      const n = SELL.newCust;
      const star = b.order_type === 'Online' ? ' *' : '';
      html += '<div class="grid2"><label class="f">Name *<input data-nc="name" value="' + esc(n.name) + '"></label><label class="f">Phone / WhatsApp *<input data-nc="phone" type="tel" inputmode="tel" value="' + esc(n.phone) + '"></label></div>' +
        '<label class="f">Address' + star + '<input data-nc="address" value="' + esc(n.address) + '"></label>' +
        '<div class="grid3"><label class="f">City' + star + '<input data-nc="city" value="' + esc(n.city) + '"></label><label class="f">PIN' + star + '<input data-nc="pin" inputmode="numeric" value="' + esc(n.pin) + '"></label><label class="f">State<input data-nc="state" value="' + esc(n.state) + '"></label></div>' +
        '<p class="muted small">If this phone number already exists, the customer\'s details are updated.</p>';
    }
    html += '</div>';

    html += '<div class="card"><h3>3. Order details</h3><div class="seg"><button data-ot="Offline" class="' + (b.order_type === 'Offline' ? 'on' : '') + '">Offline</button><button data-ot="Online" class="' + (b.order_type === 'Online' ? 'on' : '') + '">Online (ship)</button></div>' +
      '<div class="grid2"><label class="f">Date<input type="date" data-b="date" value="' + esc(b.date) + '"></label><label class="f">Channel<select data-b="channel">' + opts(S.lists.channels, b.channel, 'Choose…') + '</select></label></div>';
    if (b.order_type === 'Online') {
      html += '<div class="grid2"><label class="f">Delivery charged to customer (₹)<input type="number" inputmode="decimal" data-b="delivery" placeholder="0" value="' + esc(b.delivery) + '"></label><label class="f">Courier paid by us (₹)<input type="number" inputmode="decimal" data-b="courier_cost" placeholder="add later if not known" value="' + esc(b.courier_cost) + '"></label></div>' +
        '<label class="f">Payment<select data-b="payment">' + opts(['Prepaid', 'COD'], b.payment) + '</select></label>' +
        '<div class="grid2"><label class="f">Courier<input data-b="courier" value="' + esc(b.courier) + '"></label><label class="f">Tracking no.<input data-b="tracking" value="' + esc(b.tracking) + '"></label></div>';
    }
    html += '<label class="f">Note (optional)<input data-b="notes" value="' + esc(b.notes) + '"></label></div>';

    const sub = SELL.items.reduce(function (a, i) { return a + num(i.price); }, 0);
    const del = b.order_type === 'Online' ? num(b.delivery) : 0;
    html += '<div class="card"><div class="totalbar"><span>Total</span><span id="totalAmt">' + inr(sub + del) + '</span></div>' +
      '<div class="muted small right" id="totalSub">' + (del ? 'Items ' + inr(sub) + ' + delivery ' + inr(del) : '') + '</div>' +
      '<button class="btn block big" id="saveSale" style="margin-top:10px">Save sale &amp; create bill</button>' +
      (SELL.items.length ? '<button class="linkbtn" id="clearSale" style="margin-top:8px;width:100%">Clear and start again</button>' : '') + '</div>';
    $view.innerHTML = html;
    bindSell();
  }

  function addCode(raw) {
    const code = String(raw || '').trim().toUpperCase().replace(/^\*|\*$/g, '');
    if (!code) return false;
    const st = stockOf(code);
    if (!st) { toast('Unknown code: ' + code, true); return false; }
    const inCart = SELL.items.filter(function (i) { return i.code === code; }).length;
    SELL.items.push({ code: code, price: st.suggested_price || '' });
    vibrate();
    if (st.in_stock - inCart <= 0) toast(code + ' added – but stock shows 0 left', true); else toast(code + ' added');
    return true;
  }

  function bindSell() {
    const codeIn = document.getElementById('codeIn');
    codeIn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); if (addCode(codeIn.value)) { renderSell(); setTimeout(function () { const c = document.getElementById('codeIn'); if (c) c.focus(); }, 50); } else codeIn.select(); }
    });
    document.getElementById('camBtn').onclick = function () { openScanner(function (txt) { if (addCode(txt)) { const c = document.getElementById('scanCount'); if (c) c.textContent = SELL.items.length + ' item(s) in this sale'; } }); };
    document.getElementById('pickBtn').onclick = function () { stockPicker(); };
    document.querySelectorAll('.priceIn').forEach(function (inp) {
      inp.addEventListener('input', function () { SELL.items[+inp.dataset.i].price = inp.value; inp.classList.toggle('req-missing', inp.value === ''); updateTotal(); });
    });
    document.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { SELL.items.splice(+b.dataset.del, 1); renderSell(); }; });
    document.querySelectorAll('[data-cm]').forEach(function (b) { b.onclick = function () { SELL.custMode = b.dataset.cm; renderSell(); }; });
    document.querySelectorAll('[data-ot]').forEach(function (b) { b.onclick = function () { SELL.bill.order_type = b.dataset.ot; renderSell(); }; });
    document.querySelectorAll('[data-nc]').forEach(function (i) { i.addEventListener('input', function () { SELL.newCust[i.dataset.nc] = i.value; }); });
    document.querySelectorAll('[data-b]').forEach(function (i) { i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', function () { SELL.bill[i.dataset.b] = i.value; if (i.dataset.b === 'delivery') updateTotal(); }); });
    const cs = document.getElementById('custSearch');
    if (cs) {
      const list = document.getElementById('custList');
      cs.addEventListener('input', function () {
        const q = cs.value.trim().toLowerCase();
        if (!q) { list.hidden = true; return; }
        const qd = q.replace(/\D/g, '');
        const res = S.customers.filter(function (c) { return String(c.name).toLowerCase().indexOf(q) >= 0 || (qd && String(c.phone).indexOf(qd) >= 0); }).slice(0, 12);
        list.innerHTML = res.length ? res.map(function (c) { return '<div data-ph="' + esc(c.phone) + '"><b>' + esc(c.name) + '</b> – ' + esc(c.phone) + '<div class="muted small">' + esc(c.city || '') + '</div></div>'; }).join('')
          : '<div class="muted">No match – use "New customer"</div>';
        list.hidden = false;
        list.querySelectorAll('[data-ph]').forEach(function (d) { d.onclick = function () { SELL.customer = S.customers.find(function (c) { return String(c.phone) === d.dataset.ph; }); renderSell(); }; });
      });
    }
    const ch = document.getElementById('custChange'); if (ch) ch.onclick = function () { SELL.customer = null; renderSell(); };
    document.getElementById('saveSale').onclick = function () { saveSale(this); };
    const cl = document.getElementById('clearSale'); if (cl) cl.onclick = function () { confirmBox('Clear this sale?', 'Clear', function () { closeModal(); SELL = newSell(); renderSell(); }); };
  }
  function updateTotal() {
    const sub = SELL.items.reduce(function (a, i) { return a + num(i.price); }, 0);
    const del = SELL.bill.order_type === 'Online' ? num(SELL.bill.delivery) : 0;
    const tb = document.getElementById('totalAmt'); if (tb) tb.textContent = inr(sub + del);
    const ts = document.getElementById('totalSub'); if (ts) ts.textContent = del ? 'Items ' + inr(sub) + ' + delivery ' + inr(del) : '';
  }

  function saveSale(btn) {
    if (!SELL.items.length) return toast('Scan at least one item', true);
    if (SELL.items.some(function (i) { return i.price === '' || isNaN(Number(i.price)); })) return toast('Type the selling price for every item', true);
    let c;
    if (SELL.custMode === 'search') { if (!SELL.customer) return toast('Choose a customer or switch to "New customer"', true); c = SELL.customer; }
    else c = SELL.newCust;
    if (!c.name || !normPhone(c.phone)) return toast('Customer name and phone are required', true);
    if (normPhone(c.phone).length !== 10) return toast('Phone should be 10 digits', true);
    if (SELL.bill.order_type === 'Online' && (!c.address || !c.city || !c.pin)) return toast('Address, city and PIN are needed for online orders', true);
    if (!SELL.bill.channel) return toast('Choose the channel', true);
    busyBtn(btn, 'Saving…', async function () {
      const bill = Object.assign({}, SELL.bill);
      if (bill.order_type !== 'Online') { bill.delivery = 0; bill.courier_cost = 0; bill.courier = ''; bill.tracking = ''; }
      const r = await api('saveSale', { bill: bill, items: SELL.items, customer: { name: c.name, phone: c.phone, address: c.address, city: c.city, state: c.state, pin: c.pin } }, 'write');
      SELL = newSell();
      await afterWrite();
      toast('Saved – Bill ' + r.bill_no);
      location.hash = '#/bill/' + r.bill_no;
    });
  }

  /** Search stock by design no., colour, type or size and tap to add – for items without a label yet. */
  function stockPicker() {
    let q = '', all = false;
    modal('<h3>Pick from stock <span class="muted small" id="pkCount"></span></h3><input id="pkQ" placeholder="Design no., colour, type or size – e.g. 0012 grey xl" autocomplete="off">' +
      '<label class="row small" style="margin-top:6px"><input type="checkbox" id="pkAll"> Show out-of-stock too</label><ul class="list picker" id="pkList"></ul><button class="btn block" id="pkDone">Done</button>');
    function draw() {
      const rows = S.stock.filter(function (s) { return (all || s.in_stock > 0) && matchWords(s, q); }).slice(0, 60);
      document.getElementById('pkCount').textContent = SELL.items.length + ' in sale';
      document.getElementById('pkList').innerHTML = rows.length ? rows.map(function (s) {
        const inCart = SELL.items.filter(function (i) { return i.code === s.code; }).length;
        return '<li data-pk="' + esc(s.code) + '">' + thumb(photoOf(s)) + '<div class="spacer"><div class="code">' + esc(s.code) + '</div><div class="small">' + esc(itemLabel(s)) + '</div>' +
          '<div class="muted small">' + inr(s.suggested_price) + ' · ' + s.in_stock + ' left' + (inCart ? ' · <b style="color:var(--olive)">' + inCart + ' in sale</b>' : '') + '</div></div><span class="badge">+ Add</span></li>';
      }).join('') : '<div class="empty">No match</div>';
      document.querySelectorAll('[data-pk]').forEach(function (li) { li.onclick = function () { if (addCode(li.dataset.pk)) draw(); }; });
    }
    document.getElementById('pkQ').addEventListener('input', function (e) { q = e.target.value.trim(); draw(); });
    document.getElementById('pkAll').onchange = function (e) { all = e.target.checked; draw(); };
    document.getElementById('pkDone').onclick = function () { closeModal(); if (currentRoute === 'sell') renderSell(); };
    draw();
  }

  /* ---------------- camera scanner ---------------- */
  let scanner = null;
  function openScanner(onCode) {
    modal('<h3>Scan barcode</h3><div id="reader"></div><p class="muted small center" id="scanCount">' + SELL.items.length + ' item(s) in this sale</p>' +
      '<p class="muted small center">Hold the label flat, 10–20 cm from the camera.</p><button class="btn block" id="scanDone">Done</button>');
    document.getElementById('scanDone').onclick = function () { stopScanner(); closeModal(); if (currentRoute === 'sell') renderSell(); };
    if (typeof Html5Qrcode === 'undefined') { toast('Scanner not loaded – check internet', true); return; }
    const F = Html5QrcodeSupportedFormats;
    let last = '', lastT = 0;
    scanner = new Html5Qrcode('reader', { formatsToSupport: [F.CODE_39, F.CODE_128, F.EAN_13, F.QR_CODE], experimentalFeatures: { useBarCodeDetectorIfSupported: true }, verbose: false });
    scanner.start({ facingMode: 'environment' }, { fps: 12, qrbox: function (w, h) { return { width: Math.min(w * 0.9, 340), height: Math.min(h * 0.45, 140) }; } },
      function (txt) { const now = Date.now(); if (txt === last && now - lastT < 2000) return; last = txt; lastT = now; onCode(txt); },
      function () { }).catch(function (e) { toast('Camera not available: ' + (e && e.message ? e.message : e), true); });
  }
  function stopScanner() { if (scanner) { const s = scanner; scanner = null; try { s.stop().then(function () { s.clear(); }).catch(function () { }); } catch (e) { } } }

  /* ================= BILL VIEW ================= */
  function findSale(no) { return S.sales.find(function (b) { return String(b.bill_no) === String(no); }); }
  route('bill', 'Bill', async function (no) {
    let b = findSale(no);
    if (!b) { $view.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>'; await refresh(); b = findSale(no); }
    if (!b) { $view.innerHTML = '<div class="card"><h3>Bill ' + esc(no) + ' not found</h3></div>'; return; }
    const online = b.order_type === 'Online';
    let html = '<div class="btn-row" style="margin-bottom:12px"><button class="btn" id="bPrint">&#128424; Print</button><button class="btn light" id="bPdf">Share PDF</button>' +
      '<button class="btn light" id="bWa">WhatsApp</button>' + (online ? '<a class="btn ghost" href="#/label/' + esc(b.bill_no) + '">Shipping label</a>' : '') + '</div>';
    html += '<div id="billDoc">' + billHtml(b) + '</div>';
    html += '<div class="card" style="margin-top:12px"><h3>Manage this bill</h3>';
    if (online) html += '<div class="grid2"><label class="f">Courier<input id="eCourier" value="' + esc(b.courier) + '"></label><label class="f">Tracking no.<input id="eTrack" value="' + esc(b.tracking) + '"></label></div>' +
      '<div class="grid2"><label class="f">Payment<select id="ePay">' + opts(['Prepaid', 'COD'], b.payment) + '</select></label><label class="f">Courier paid by us (₹)<input id="eCost" type="number" inputmode="decimal" value="' + esc(b.courier_cost || '') + '"></label></div>' +
      '<button class="btn light block" id="eSave">Save shipping details</button><hr>';
    html += '<p class="muted small">Returned item? Tap it to mark / unmark.</p><ul class="list">' + b.items.map(function (i, idx) {
      return '<li data-ret="' + idx + '"><span class="code">' + esc(i.code) + '</span><span class="spacer">' + esc(itemLabel(i)) + ' · ' + inr(i.price) + '</span>' + (i.returned ? '<span class="badge red">Returned</span>' : '<span class="badge">Sold</span>') + '</li>';
    }).join('') + '</ul><hr><div class="muted small">Sold by ' + esc(b.sold_by || '-') + ' · Profit <b>' + inr(b.profit) + '</b>' +
      (online ? ' (items ' + inr(b.items_profit) + ' + delivery ' + inr(b.delivery) + ' − courier ' + inr(b.courier_cost) + ' − packing ' + inr(b.pack_cost) + ')' + (!b.courier_cost ? '<br><span style="color:var(--red)">Courier cost not entered yet</span>' : '') : '') + '</div>' +
      '<button class="btn danger block" id="bDel" style="margin-top:10px">Delete this bill</button></div>';
    $view.innerHTML = html;
    document.getElementById('bPrint').onclick = function () { printHtml(billHtml(b), 'bill'); };
    document.getElementById('bPdf').onclick = function () { shareBillPdf(b); };
    document.getElementById('bWa').onclick = function () { window.open(waLink(b), '_blank'); };
    if (online) document.getElementById('eSave').onclick = function () {
      busyBtn(this, 'Saving…', async function () { await api('updateSale', { bill_no: b.bill_no, fields: { courier: val('eCourier'), tracking: val('eTrack'), payment: val('ePay'), courier_cost: val('eCost') } }, 'write'); await afterWrite(); toast('Saved'); render(); });
    };
    document.querySelectorAll('[data-ret]').forEach(function (li) {
      li.onclick = function () {
        const i = b.items[+li.dataset.ret];
        confirmBox((i.returned ? 'Mark ' + i.code + ' as NOT returned?' : 'Mark ' + i.code + ' as returned? It goes back into stock.'), 'Yes', function (btn) {
          busyBtn(btn, 'Updating…', async function () { await api('setReturned', { bill_no: b.bill_no, index: +li.dataset.ret, returned: !i.returned }, 'write'); await afterWrite(); closeModal(); render(); });
        });
      };
    });
    document.getElementById('bDel').onclick = function () {
      confirmBox('Delete bill ' + b.bill_no + '? Items go back into stock. This cannot be undone.', 'Delete', function (btn) {
        busyBtn(btn, 'Deleting…', async function () { await api('deleteSale', { bill_no: b.bill_no }, 'write'); await afterWrite(); closeModal(); toast('Deleted'); location.hash = '#/sales'; });
      });
    };
  }, 'more');

  function billHtml(b) {
    const s = S.settings;
    const tax = b.tax_invoice;
    if (tax) return taxInvoiceHtml(b);
    const rows = b.items.map(function (i, idx) {
      const disc = Math.max(0, num(i.suggested_price) - i.price);
      const mrp = Math.max(num(i.suggested_price), i.price);
      return '<tr><td>' + (idx + 1) + '</td><td class="l">' + esc(i.type) + (i.colour ? ' – ' + esc(i.colour) : '') + (i.returned ? ' <span class="returned-tag">(returned)</span>' : '') + '</td><td>' + esc(i.size) + '</td><td>' + esc(i.code) + '</td><td>1</td>' +
        '<td class="n">' + Number(mrp).toLocaleString('en-IN') + '</td><td class="n">' + (disc ? Number(disc).toLocaleString('en-IN') : '') + '</td><td class="n">' + Number(i.price).toLocaleString('en-IN') + '</td></tr>';
    }).join('');
    const addr = [b.address, [b.city, b.state].filter(Boolean).join(', ') + (b.pin ? ' – ' + b.pin : '')].filter(function (x) { return x && x.trim(); });
    return '<div class="doc bill-doc">' +
      '<div class="bill-head"><img src="logo.png" alt="logo"><div class="bill-title"><h1>' + (tax ? 'TAX INVOICE' : 'BILL') + '</h1>' +
      '<div><b>Bill No:</b> ' + esc(b.bill_no) + '</div><div><b>Date:</b> ' + fdate(b.date) + '</div></div></div>' +
      '<div class="bill-sub">' + esc(s.city) + ' &nbsp;·&nbsp; WhatsApp: ' + esc(s.whatsapp) + ' &nbsp;·&nbsp; Instagram: ' + esc(s.instagram) + '</div>' +
      (tax && s.gstin ? '<div class="bill-gstin">GSTIN: ' + esc(s.gstin) + '</div>' : '') + '<hr class="bill-rule">' +
      '<div class="bill-to"><div><div class="lbl">BILL TO</div><div style="font-size:15px;font-weight:700">' + esc(b.name) + '</div><div>Phone: ' + esc(b.phone) + '</div>' +
      addr.map(function (a) { return '<div>' + esc(a) + '</div>'; }).join('') + '</div>' +
      '<div style="text-align:right"><div><b>Order:</b> ' + esc(b.order_type) + '</div><div><b>Payment:</b> ' + esc(b.payment) + '</div>' + (b.channel ? '<div><b>Channel:</b> ' + esc(b.channel) + '</div>' : '') + '</div></div>' +
      '<table class="bill-items"><thead><tr><th>#</th><th>Item</th><th>Size</th><th>Code</th><th>Qty</th><th>Price (₹)</th><th>Disc. (₹)</th><th>Amount (₹)</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="bill-totals"><div><span>Subtotal</span><span>' + inr(b.subtotal) + '</span></div>' + (b.delivery ? '<div><span>Delivery charge</span><span>' + inr(b.delivery) + '</span></div>' : '') +
      '<div class="grand"><span>TOTAL</span><span>' + inr(b.total) + '</span></div>' + (b.gst > 0 ? '<div class="small" style="justify-content:flex-end">Prices include GST of ' + inr(b.gst, true) + '</div>' : '') + '</div>' +
      '<div class="bill-words">Amount in words: ' + words(b.total) + '</div>' +
      '<div class="bill-foot"><div>' + esc(s.footer) + '</div><div class="thanks">' + esc(s.thanks) + '</div><div style="color:#888;font-size:9px;margin-top:4px">This is a computer-generated bill.</div></div></div>';
  }

  /** GST tax invoice: taxable value, HSN, GST %, CGST+SGST (same state) or IGST (other state). */
  function taxInvoiceHtml(b) {
    const s = S.settings;
    const n2 = function (v) { return Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    const kept = b.items;
    const rows = kept.map(function (i, idx) {
      return '<tr><td>' + (idx + 1) + '</td><td class="l">' + esc(i.type) + (i.colour ? ' – ' + esc(i.colour) : '') + ' (' + esc(i.size) + ')' + (i.returned ? ' <span class="returned-tag">(returned)</span>' : '') + '<div style="font-size:9px;color:#666">' + esc(i.code) + '</div></td>' +
        '<td>' + esc(i.hsn || '-') + '</td><td>1</td><td class="n">' + n2(i.taxable) + '</td><td>' + (i.gst_rate || 0) + '%</td><td class="n">' + n2(i.price) + '</td></tr>';
    }).join('');
    const byRate = {};
    kept.forEach(function (i) { const r = i.gst_rate || 0; const g = byRate[r] || (byRate[r] = { taxable: 0, cgst: 0, sgst: 0, igst: 0 }); g.taxable += i.taxable; g.cgst += i.cgst; g.sgst += i.sgst; g.igst += i.igst; });
    const taxable = kept.reduce(function (a, i) { return a + i.taxable; }, 0);
    let taxLines = '';
    Object.keys(byRate).sort().forEach(function (r) {
      const g = byRate[r];
      if (b.inter_state) taxLines += '<div><span>IGST @ ' + r + '% on ' + n2(g.taxable) + '</span><span>' + n2(g.igst) + '</span></div>';
      else taxLines += '<div><span>CGST @ ' + (r / 2) + '%</span><span>' + n2(g.cgst) + '</span></div><div><span>SGST @ ' + (r / 2) + '%</span><span>' + n2(g.sgst) + '</span></div>';
    });
    const addr = [b.address, [b.city, b.state].filter(Boolean).join(', ') + (b.pin ? ' – ' + b.pin : '')].filter(function (x) { return x && x.trim(); });
    return '<div class="doc bill-doc">' +
      '<div class="bill-head"><img src="logo.png" alt="logo"><div class="bill-title"><h1>TAX INVOICE</h1>' +
      '<div><b>Invoice No:</b> ' + esc(b.bill_no) + '</div><div><b>Date:</b> ' + fdate(b.date) + '</div></div></div>' +
      '<div class="bill-sub">' + esc(s.business_name) + ' &nbsp;·&nbsp; ' + esc(s.city) + ' &nbsp;·&nbsp; WhatsApp: ' + esc(s.whatsapp) + ' &nbsp;·&nbsp; Instagram: ' + esc(s.instagram) + '</div>' +
      '<div class="bill-gstin">GSTIN: ' + esc(s.gstin || '(enter GSTIN in Settings)') + ' &nbsp;·&nbsp; State: ' + esc(s.home_state || 'Maharashtra') + '</div><hr class="bill-rule">' +
      '<div class="bill-to"><div><div class="lbl">BILL TO</div><div style="font-size:15px;font-weight:700">' + esc(b.name) + '</div><div>Phone: ' + esc(b.phone) + '</div>' +
      addr.map(function (a) { return '<div>' + esc(a) + '</div>'; }).join('') + '</div>' +
      '<div style="text-align:right"><div><b>Place of supply:</b> ' + esc(b.place_of_supply) + '</div><div><b>Order:</b> ' + esc(b.order_type) + '</div><div><b>Payment:</b> ' + esc(b.payment) + '</div></div></div>' +
      '<table class="bill-items"><thead><tr><th>#</th><th>Item</th><th>HSN</th><th>Qty</th><th>Taxable (₹)</th><th>GST</th><th>Amount (₹)</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="bill-totals" style="width:300px"><div><span>Taxable value</span><span>' + n2(taxable) + '</span></div>' + taxLines +
      (b.delivery ? '<div><span>Delivery charge</span><span>' + n2(b.delivery) + '</span></div>' : '') +
      '<div class="grand"><span>TOTAL</span><span>' + inr(b.total, true) + '</span></div></div>' +
      '<div class="bill-words">Amount in words: ' + words(b.total) + '</div>' +
      '<div class="bill-foot"><div>' + esc(s.footer) + '</div><div class="thanks">' + esc(s.thanks) + '</div><div style="color:#888;font-size:9px;margin-top:4px">This is a computer-generated invoice.</div></div></div>';
  }

  function waLink(b) {
    const s = S.settings;
    const lines = ['*' + s.business_name + '* – Bill ' + b.bill_no + ' (' + fdate(b.date) + ')', ''];
    b.items.forEach(function (i, idx) { lines.push((idx + 1) + '. ' + i.type + (i.colour ? ' – ' + i.colour : '') + ' (' + i.size + ') – ' + inr(i.price) + (i.returned ? ' (returned)' : '')); });
    if (b.delivery) lines.push('Delivery – ' + inr(b.delivery));
    lines.push('*Total: ' + inr(b.total) + '*' + (b.payment === 'COD' ? ' (COD)' : ''));
    if (b.courier || b.tracking) lines.push('', 'Courier: ' + (b.courier || '') + (b.tracking ? ' – Tracking: ' + b.tracking : ''));
    lines.push('', s.footer, s.thanks);
    return 'https://wa.me/91' + normPhone(b.phone) + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  /** Step 1 builds the PDF; step 2 (a fresh tap on "Send PDF") opens the share sheet – iPhone requires that fresh tap. */
  async function shareBillPdf(b) {
    if (typeof html2pdf === 'undefined') return toast('PDF tool not loaded – check internet', true);
    modal('<h3>Bill ' + esc(b.bill_no) + ' – PDF</h3><div class="center" id="pdfState"><div class="spinner" style="margin:16px auto"></div><p class="muted">Preparing PDF…</p></div>');
    try {
      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff';
      holder.innerHTML = billHtml(b);
      document.body.appendChild(holder);
      const blob = await html2pdf().set({ margin: 8, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4' } })
        .from(holder.firstChild).outputPdf('blob');
      holder.remove();
      const name = 'Avantikaar-Bill-' + b.bill_no + '.pdf';
      const file = new File([blob], name, { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      document.getElementById('pdfState').innerHTML = '<p>✔ PDF ready</p><div class="btn-row">' +
        (canShare ? '<button class="btn big" id="pdfSend">Send PDF (WhatsApp…)</button>' : '') +
        '<a class="btn light big" id="pdfOpen" href="' + url + '" target="_blank" download="' + name + '">' + (canShare ? 'Open PDF' : 'Download PDF') + '</a></div>' +
        '<button class="linkbtn" id="pdfClose" style="margin-top:10px">Close</button>';
      if (canShare) document.getElementById('pdfSend').onclick = function () {
        navigator.share({ files: [file], title: 'Bill ' + b.bill_no }).then(closeModal).catch(function (e) { if (e && e.name !== 'AbortError') toast('Share failed: ' + e.message, true); });
      };
      document.getElementById('pdfClose').onclick = closeModal;
    } catch (e) { closeModal(); toast('PDF failed: ' + e.message, true); }
  }

  /* ---------------- printing ---------------- */
  function printHtml(html, kind) {
    const root = document.getElementById('print-root');
    root.innerHTML = html;
    let st = document.getElementById('pageStyle');
    if (!st) { st = document.createElement('style'); st.id = 'pageStyle'; document.head.appendChild(st); }
    st.textContent = kind === 'barcodes' ? '@page { size: A4 portrait; margin: 0; }' : '@page { size: A4 portrait; margin: 10mm; }';
    document.body.classList.add('printing');
    const imgs = Array.prototype.slice.call(root.querySelectorAll('img'));
    Promise.all(imgs.map(function (im) { return im.complete ? 1 : new Promise(function (r) { im.onload = im.onerror = r; }); })).then(function () {
      setTimeout(function () { window.print(); setTimeout(function () { document.body.classList.remove('printing'); root.innerHTML = ''; }, 500); }, 100);
    });
  }

  /* ================= SHIPPING LABEL ================= */
  route('label', 'Shipping Label', async function (no) {
    let b = findSale(no);
    if (!b) { await refresh(); b = findSale(no); }
    if (!b) { $view.innerHTML = '<div class="card"><h3>Bill not found</h3></div>'; return; }
    if (b.order_type !== 'Online') { $view.innerHTML = '<div class="card"><h3>Offline order</h3><p>Bill ' + esc(no) + ' is an offline order – no shipping label needed.</p></div>'; return; }
    const missing = !b.address || !b.city || !b.pin;
    $view.innerHTML = (missing ? '<div class="card" style="border-color:var(--red)"><b style="color:var(--red)">Address incomplete.</b> Update the customer in More → Customers.</div>' : '') +
      '<div class="btn-row" style="margin-bottom:12px"><button class="btn" id="lPrint">&#128424; Print label</button></div>' + labelHtml(b) +
      '<p class="muted small center">Prints on the top half of an A4 sheet – use half-A4 sticker paper.</p>';
    document.getElementById('lPrint').onclick = function () { printHtml(labelHtml(b), 'label'); };
  }, 'more');
  function labelHtml(b) {
    const s = S.settings;
    const count = b.items.filter(function (i) { return !i.returned; }).length;
    return '<div class="ship-label"><div class="lbl">SHIP TO:</div><div class="to-name">' + esc(b.name) + '</div><div class="to-addr">' + esc(b.address) + '</div>' +
      '<div class="to-city">' + esc([b.city, b.state].filter(Boolean).join(', ')) + (b.pin ? ' – ' + esc(b.pin) : '') + '</div><div class="to-phone">Mobile: ' + esc(b.phone) + '</div>' +
      '<div class="meta"><span>Bill No: ' + esc(b.bill_no) + ' &nbsp; Items: ' + count + '</span><span>' + (b.courier ? 'Courier: ' + esc(b.courier) : '') + (b.tracking ? ' · ' + esc(b.tracking) : '') + '</span></div>' +
      '<div class="pay">' + (b.payment === 'COD' ? 'COD – COLLECT ' + inr(b.total) : 'PREPAID') + '</div>' +
      '<div class="from"><div><div class="lbl">FROM:</div><b>' + esc(s.business_name) + '</b><div>' + esc(s.city) + '</div><div>WhatsApp: ' + esc(s.whatsapp) + '</div><div>Instagram: ' + esc(s.instagram) + '</div></div><img src="logo.png" alt=""></div></div>';
  }

  /* ================= SALES HISTORY ================= */
  route('sales', 'Sales & Bills', function () {
    let q = '';
    function draw() {
      const ql = q.toLowerCase();
      const rows = S.sales.filter(function (b) { return !ql || String(b.bill_no).indexOf(ql) >= 0 || String(b.name).toLowerCase().indexOf(ql) >= 0 || String(b.phone).indexOf(ql) >= 0; });
      document.getElementById('salesList').innerHTML = rows.length ? rows.map(function (b) {
        return '<li onclick="location.hash=\'#/bill/' + esc(b.bill_no) + '\'"><div class="spacer"><div class="t">#' + esc(b.bill_no) + ' · ' + esc(b.name) + '</div><div class="muted small">' + fdate(b.date) + ' · ' + b.items.length + ' pcs · ' + esc(b.channel) + '</div></div>' +
          '<div class="right"><b>' + inr(b.total) + '</b><div>' + (b.order_type === 'Online' ? '<span class="badge">' + esc(b.payment) + '</span>' : '<span class="badge green">Offline</span>') + '</div></div></li>';
      }).join('') : '<div class="empty">No bills</div>';
    }
    $view.innerHTML = '<div class="card"><input id="sq" placeholder="Search bill no, name or phone"></div><div class="card"><ul class="list" id="salesList"></ul></div>';
    document.getElementById('sq').addEventListener('input', function (e) { q = e.target.value.trim(); draw(); });
    draw();
  }, 'more');

  /* ================= STOCK ================= */
  let stockFilter = { q: '', type: '', colour: '', onlyIn: true, view: 'design' };
  route('stock', 'Stock', function () {
    function match(s) {
      return (!stockFilter.type || s.type === stockFilter.type) && (!stockFilter.colour || s.colour === stockFilter.colour) && (!stockFilter.onlyIn || s.in_stock > 0) && matchWords(s, stockFilter.q);
    }
    function draw() {
      const rows = S.stock.filter(match);
      const pcs = rows.reduce(function (a, s) { return a + Math.max(0, s.in_stock); }, 0);
      const val2 = rows.reduce(function (a, s) { return a + Math.max(0, s.stock_value); }, 0);
      document.getElementById('stockSum').textContent = rows.length + ' SKUs · ' + pcs + ' pcs · ' + inr(val2) + ' at cost';
      let html = '';
      if (!rows.length) html = '<div class="empty">' + (S.stock.length ? 'No match' : 'No stock yet – add a purchase or import the SKU Master Excel (More → Import)') + '</div>';
      else if (stockFilter.view === 'design') {
        // one card per design (or per old-style code), sizes as chips
        const groups = {}, order = [];
        rows.forEach(function (s) { const k = s.design ? designKey(s.code) + '-' + (s.colour || '') : s.code; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(s); });
        html = '<ul class="list">' + order.map(function (k) {
          const g = groups[k].sort(function (a, b) { return sizeRank(a.size) - sizeRank(b.size); }), f = g[0];
          const total = g.reduce(function (a, s) { return a + Math.max(0, s.in_stock); }, 0);
          return '<li class="dgroup">' + thumb(photoOf(f), 'lg') + '<div class="spacer"><div class="t"><span class="code">' + esc(f.design ? designKey(f.code) : f.code) + '</span> ' + esc(f.type) + '</div>' +
            '<div class="small">' + esc([f.colour, f.name].filter(Boolean).join(' · ') || ' ') + ' · ' + inr(f.suggested_price) + '</div><div class="sizechips">' +
            g.map(function (s) { return '<span class="szc ' + (s.in_stock <= 0 ? 'out' : s.status === 'Low' ? 'low' : '') + '" data-code="' + esc(s.code) + '">' + esc(s.size) + ' <b>' + s.in_stock + '</b></span>'; }).join('') +
            '</div></div><div class="right"><b style="font-size:18px">' + total + '</b><div class="muted small">pcs</div></div></li>';
        }).join('') + '</ul>';
      } else {
        html = '<ul class="list">' + rows.map(function (s) {
          return '<li data-code="' + esc(s.code) + '">' + thumb(photoOf(s), 'sm') + '<div class="spacer"><div class="t"><span class="code">' + esc(s.code) + '</span></div><div class="small">' + esc(itemLabel(s)) + '</div>' +
            '<div class="muted small">Cost ' + inr(s.avg_cost, true) + ' · Price ' + inr(s.suggested_price) + ' · Sold ' + s.sold + '/' + s.bought + '</div></div>' +
            '<div class="right"><b style="font-size:18px">' + s.in_stock + '</b><div>' + badge(s.status) + '</div></div></li>';
        }).join('') + '</ul>';
      }
      document.getElementById('stockList').innerHTML = html;
      document.querySelectorAll('#stockList [data-code]').forEach(function (el) { el.onclick = function (e) { e.stopPropagation(); stockDetail(el.dataset.code); }; });
      document.querySelectorAll('#stockList li.dgroup').forEach(function (li) { li.onclick = function () { const c = li.querySelector('[data-code]'); if (c) stockDetail(c.dataset.code); }; });
    }
    const types = Array.from(new Set(S.stock.map(function (s) { return s.type; })));
    const colours = Array.from(new Set(S.stock.map(function (s) { return s.colour; }).filter(Boolean))).sort();
    $view.innerHTML = '<div class="card"><input id="stq" placeholder="Search design no., colour, type, size" value="' + esc(stockFilter.q) + '"><div class="chips" style="margin-top:10px"><span class="chip' + (!stockFilter.type ? ' on' : '') + '" data-t="">All</span>' +
      types.map(function (t) { return '<span class="chip' + (stockFilter.type === t ? ' on' : '') + '" data-t="' + esc(t) + '">' + esc(t) + '</span>'; }).join('') + '</div>' +
      '<div class="grid2"><select id="stCol">' + opts(colours, stockFilter.colour, 'All colours') + '</select><div class="seg" style="margin:0"><button data-v="design" class="' + (stockFilter.view === 'design' ? 'on' : '') + '">Designs</button><button data-v="sku" class="' + (stockFilter.view === 'sku' ? 'on' : '') + '">SKUs</button></div></div>' +
      '<label class="row small" style="margin-top:8px"><input type="checkbox" id="onlyIn"' + (stockFilter.onlyIn ? ' checked' : '') + '> Only items in stock</label></div>' +
      '<div class="card"><div class="row" style="justify-content:space-between"><div class="muted small" id="stockSum"></div><button class="linkbtn small" id="stXls">&#11015; Excel</button></div><div id="stockList"></div></div>';
    document.getElementById('stq').addEventListener('input', function (e) { stockFilter.q = e.target.value.trim(); draw(); });
    document.getElementById('onlyIn').onchange = function (e) { stockFilter.onlyIn = e.target.checked; draw(); };
    document.getElementById('stXls').onclick = downloadStock;
    document.getElementById('stCol').onchange = function (e) { stockFilter.colour = e.target.value; draw(); };
    document.querySelectorAll('[data-v]').forEach(function (b) { b.onclick = function () { stockFilter.view = b.dataset.v; document.querySelectorAll('[data-v]').forEach(function (x) { x.classList.toggle('on', x === b); }); draw(); }; });
    document.querySelectorAll('.chip').forEach(function (c) { c.onclick = function () { document.querySelectorAll('.chip').forEach(function (x) { x.classList.remove('on'); }); c.classList.add('on'); stockFilter.type = c.dataset.t; draw(); }; });
    draw();
  });
  function stockDetail(code) {
    const s = stockOf(code);
    if (!s) return;
    const d = designOf(s.design);
    const siblings = s.design ? S.stock.filter(function (x) { return x.design === s.design && x.code !== s.code; }) : [];
    modal((photoOf(s) ? '<img class="detail-photo" src="' + esc(photoOf(s)) + '" alt="" onerror="this.remove()">' : '') +
      '<h3><span class="code">' + esc(s.code) + '</span></h3><div style="margin:-6px 0 8px">' + esc(itemLabel(s)) + (s.name ? ' · ' + esc(s.name) : '') + '</div><table class="t"><tbody>' +
      '<tr><td>In stock</td><td class="n"><b>' + s.in_stock + '</b></td></tr><tr><td>Bought</td><td class="n">' + s.bought + '</td></tr><tr><td>Sold</td><td class="n">' + s.sold + '</td></tr><tr><td>Returned</td><td class="n">' + s.returned + '</td></tr>' +
      '<tr><td>Rate on bill</td><td class="n">' + inr(s.avg_rate, true) + '</td></tr><tr><td>+ GST, shipping &amp; other on bill</td><td class="n">' + inr(s.avg_share, true) + '</td></tr>' +
      '<tr><td>+ Label, tag &amp; stitching</td><td class="n">' + inr(s.avg_finish, true) + '</td></tr>' +
      '<tr><td><b>Real cost / pc</b></td><td class="n"><b>' + inr(s.avg_cost, true) + '</b></td></tr><tr><td>Margin / pc (offline)</td><td class="n">' + inr(s.margin, true) + '</td></tr>' +
      '<tr><td>Stock value</td><td class="n">' + inr(s.stock_value) + '</td></tr></tbody></table>' +
      (siblings.length ? '<div class="small muted" style="margin-top:8px">Same design: ' + siblings.map(function (x) { return '<a href="#" data-sib="' + esc(x.code) + '">' + esc((x.colour || '') + ' ' + x.size) + ' (' + x.in_stock + ')</a>'; }).join(', ') + '</div>' : '') +
      '<div class="card" style="margin:12px 0 0;background:var(--olive-l)"><label class="f" style="margin-bottom:8px">Selling price (₹)<input id="sdPrice" type="number" inputmode="decimal" value="' + esc(s.suggested_price) + '"></label>' +
      '<button class="btn block" id="sdSave">Save new price</button><p class="muted small" style="margin:6px 0 0">Used on the Sell screen and new barcode labels. Past bills don\'t change.</p></div>' +
      '<div class="btn-row" style="margin-top:12px">' + (s.design ? '<button class="btn light" id="sdDesign">Design details &amp; photo</button>' : '') + '<button class="btn light" id="sdLbl">Print labels</button><button class="btn light" id="sdClose">Close</button></div>');
    document.getElementById('sdClose').onclick = closeModal;
    document.querySelectorAll('[data-sib]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); stockDetail(a.dataset.sib); }; });
    document.getElementById('sdLbl').onclick = function () { closeModal(); location.hash = '#/barcodes/code/' + encodeURIComponent(s.code); };
    if (s.design) document.getElementById('sdDesign').onclick = function () { designForm(s.design, s.type); };
    document.getElementById('sdSave').onclick = function () {
      const p = num(val('sdPrice'));
      if (p <= 0) return toast('Enter a price above 0', true);
      busyBtn(this, 'Saving…', async function () { await api('updateStockPrice', { code: s.code, price: p }, 'write'); await afterWrite(); closeModal(); toast('Price updated to ' + inr(p)); render(); });
    };
  }
  /** Current stock as Excel: bought − sold = in stock, per SKU. */
  function downloadStock() {
    if (typeof XLSX === 'undefined') return toast('Excel tool not loaded – check internet', true);
    const rows = S.stock.slice().sort(function (a, b) { return String(a.design || a.code).localeCompare(String(b.design || b.code)) || sizeRank(a.size) - sizeRank(b.size); })
      .map(function (s) { return { SKU: s.code, Category: s.type, 'Design No.': s.design || '', Colour: s.colour || '', Size: s.size, Bought: s.bought, Sold: s.sold, Returned: s.returned, 'In stock': s.in_stock,
        'Selling price (₹)': s.suggested_price, 'Real cost / pc (₹)': s.avg_cost, 'Stock value at cost (₹)': s.stock_value, Status: s.status }; });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No stock yet' }]);
    ws['!cols'] = [{ wch: 17 }, { wch: 18 }, { wch: 10 }, { wch: 11 }, { wch: 6 }, { wch: 8 }, { wch: 6 }, { wch: 9 }, { wch: 9 }, { wch: 15 }, { wch: 16 }, { wch: 19 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Stock ' + today());
    XLSX.writeFile(wb, 'Avantikaar_Stock_' + today() + '.xlsx');
  }
  /** Design details (shared by all colours/sizes of one design number) + photo. Not part of the SKU. */
  function designForm(no, type) {
    const d = designOf(no) || { design_no: pad4(no), type: type };
    let file = null;
    const f = function (k, l, ph) { return '<label class="f">' + l + '<input data-dz="' + k + '" placeholder="' + esc(ph || '') + '" value="' + esc(d[k] || '') + '"></label>'; };
    modal('<h3>Design ' + esc(pad4(no)) + ' · ' + esc(d.type || type || '') + '</h3>' +
      '<div class="attach">' + thumb(d.photo, 'lg') + '<div class="spacer small" id="dzFileName">' + (d.photo ? 'Photo saved' : 'No photo yet') + '</div><label class="btn light" style="padding:8px 12px">' + (d.photo ? 'Change' : 'Add photo') + '<input type="file" id="dzFile" accept="image/*"></label></div>' +
      f('name', 'Name (optional)', 'e.g. Jaipuri pintuck kurti') + '<div class="grid2">' + f('fabric', 'Fabric', 'Cotton, Rayon…') + f('neck', 'Neck', 'Round, V, Collar…') + '</div>' +
      '<div class="grid2">' + f('sleeve', 'Sleeve', '3/4, Full, Sleeveless…') + f('details', 'Other details', 'Pockets, buttons, belt…') + '</div>' +
      '<p class="muted small">These details belong to the design (all its colours and sizes). They don\'t change the SKU.</p>' +
      '<div class="btn-row"><button class="btn light" id="dzC">Cancel</button><button class="btn" id="dzS">Save</button></div>');
    document.getElementById('dzFile').onchange = function () { file = this.files[0] || null; document.getElementById('dzFileName').innerHTML = file ? '<b>' + esc(file.name) + '</b><br><span class="muted">will be saved to Google Drive</span>' : ''; };
    document.getElementById('dzC').onclick = closeModal;
    document.getElementById('dzS').onclick = function () {
      const o = { design_no: pad4(no), type: d.type || type };
      document.querySelectorAll('[data-dz]').forEach(function (i) { o[i.dataset.dz] = i.value.trim(); });
      busyBtn(this, 'Saving…', async function () {
        await api('saveDesign', { design: o }, 'write');
        if (file) { const enc = await encodeFile(file, 900); await api('uploadDesignPhoto', Object.assign({ design_no: o.design_no, type: o.type }, enc), 'write'); }
        await afterWrite(); closeModal(); toast('Design ' + o.design_no + ' saved'); render();
      });
    };
  }

  /* ================= BUY (purchase entry with size grid) ================= */
  route('buy', 'New Purchase', function () { renderBuy(); });
  function renderBuy() {
    const b = BUY.bill;
    const opening = b.wholesaler === OPENING;
    const wOpts = S.wholesalers.filter(function (w) { return w.name !== OPENING; }).map(function (w) { return w.name; });
    let html = '<div class="card"><h3>Invoice details</h3>' +
      '<label class="f">Wholesaler * <button class="linkbtn small" id="newW" style="float:right;padding:0">+ New wholesaler</button><select data-bb="wholesaler">' +
      opts(wOpts.concat([{ value: OPENING, label: 'Opening stock (no bill)' }]), b.wholesaler, 'Choose…') + '</select></label>';
    if (opening) {
      html += '<div class="grid2"><label class="f">Reference<input data-bb="bill_no" placeholder="OPEN-' + esc(today()) + '" value="' + esc(b.bill_no) + '"></label><label class="f">Date<input type="date" data-bb="date" value="' + esc(b.date) + '"></label></div>' +
        '<p class="muted small">Stock you already have. Enter your cost per piece as the rate. No GST or shipping.</p>';
    } else {
      html += '<div class="grid2"><label class="f">Bill / Invoice no. *<input data-bb="bill_no" value="' + esc(b.bill_no) + '"></label><label class="f">Bill date *<input type="date" data-bb="date" value="' + esc(b.date) + '"></label></div>' +
        '<div class="grid3"><label class="f">GST on bill (₹)<input type="number" inputmode="decimal" data-bb="gst" value="' + esc(b.gst) + '"></label><label class="f">Shipping (₹)<input type="number" inputmode="decimal" data-bb="shipping" value="' + esc(b.shipping) + '"></label><label class="f">Other (₹)<input type="number" inputmode="decimal" data-bb="other" value="' + esc(b.other) + '"></label></div>' +
        '<div class="grid2"><label class="f">Amount paid (₹)<input type="number" inputmode="decimal" data-bb="paid" value="' + esc(b.paid) + '"></label><label class="f">Total pcs on invoice<input type="number" inputmode="numeric" data-bb="invoice_pieces" value="' + esc(b.invoice_pieces) + '"></label></div>' +
        '<div class="attach"><span style="font-size:22px">&#128206;</span><div class="spacer small">' + (BUY.file ? '<b>' + esc(BUY.file.name) + '</b><br><span class="muted">will be saved to Google Drive</span>' : 'Attach bill photo or PDF <span class="muted">(optional)</span>') + '</div>' +
        '<label class="btn light" style="padding:8px 12px">' + (BUY.file ? 'Change' : 'Choose') + '<input type="file" id="billFile" accept="image/*,application/pdf"></label></div>';
    }
    html += '<label class="f" style="margin-top:10px">Notes<input data-bb="notes" value="' + esc(b.notes) + '"></label></div>';

    html += BUY.groups.map(function (g, gi) {
      const pcs = Object.keys(g.sizes).reduce(function (a, k) { return a + num(g.sizes[k]); }, 0);
      const dz = designOf(g.design);
      const clash = dz && g.type && dz.type && dz.type !== g.type;
      return '<div class="card"><h3>Item ' + (gi + 1) + (g.type ? ' · ' + esc(g.type) : '') + ' <span class="code muted" id="gsku' + gi + '">' + esc(groupSkuHint(g)) + '</span>' +
        (BUY.groups.length > 1 ? '<button class="x-btn" data-gdel="' + gi + '" style="width:36px">&times;</button>' : '') + '</h3>' +
        '<label class="f">Clothing type *<select data-g="type" data-gi="' + gi + '">' + opts(S.lists.types.map(function (t) { return t.type; }), g.type, 'Choose…') + '</select></label>' +
        '<div class="grid2"><label class="f">Design No. * <button class="linkbtn small" data-gnew="' + gi + '" style="float:right;padding:0">New no.</button><input type="number" inputmode="numeric" min="1" data-g="design" data-gi="' + gi + '" placeholder="e.g. ' + pad4(nextDesignNo()) + '" value="' + esc(g.design) + '"></label>' +
        '<label class="f">Colour *<select data-g="colour" data-gi="' + gi + '">' + opts((S.lists.colours || []).map(function (c) { return c.colour; }), g.colour, 'Choose…') + '</select></label></div>' +
        '<div class="small" id="gdz' + gi + '" style="margin:-4px 0 8px">' + designHint(g) + '</div>' +
        (clash ? '' : '<div class="attach" style="margin-bottom:10px">' + thumb(g.photoUrl || (dz && dz.photo), 'sm') + '<div class="spacer small">' + (g.photo ? '<b>' + esc(g.photo.name) + '</b>' : dz && dz.photo ? 'Design photo saved' : 'Design photo <span class="muted">(optional)</span>') + '</div>' +
          '<label class="btn light" style="padding:8px 12px">' + (g.photo || (dz && dz.photo) ? 'Change' : 'Add') + '<input type="file" accept="image/*" data-gphoto="' + gi + '"></label></div>') +
        '<div class="grid2"><label class="f">' + (opening ? 'Cost' : 'Rate') + ' / pc (₹) *<input type="number" inputmode="decimal" data-g="rate" data-gi="' + gi + '" value="' + esc(g.rate) + '"></label>' +
        '<label class="f">Selling price (₹)<input type="number" inputmode="decimal" data-g="suggested_price" data-gi="' + gi + '" value="' + esc(g.suggested_price) + '"></label></div>' +
        '<label class="f">Label + tag + stitching (₹ / pc)<input type="number" inputmode="decimal" data-g="finish" data-gi="' + gi + '" placeholder="' + esc(num(S.settings.finish_cost)) + ' (from Settings)" value="' + esc(g.finish) + '"></label>' +
        '<div class="muted small" style="margin-bottom:6px">Pieces per size <b id="gpcs' + gi + '">' + (pcs ? '· ' + pcs + ' pcs' : '') + '</b></div>' +
        '<div class="size-grid">' + S.lists.sizes.map(function (sz) {
          return '<label class="size-cell"><span>' + esc(sz) + '</span><input type="number" inputmode="numeric" min="0" placeholder="-" data-sz="' + esc(sz) + '" data-gi="' + gi + '" value="' + esc(g.sizes[sz] || '') + '"></label>';
        }).join('') + '</div>' +
        '<label class="f" style="margin-top:10px">Description (optional)<input data-g="description" data-gi="' + gi + '" value="' + esc(g.description) + '"></label>' +
        '<div class="muted small" id="ginfo' + gi + '"></div></div>';
    }).join('');
    html += '<button class="btn light block" id="addGroup" style="margin-bottom:12px">+ Add another design / colour</button>';
    html += '<div class="card" id="buySummary"></div><button class="btn block big" id="saveBuy">Save purchase</button><div style="height:10px"></div>';
    $view.innerHTML = html;

    document.querySelectorAll('[data-bb]').forEach(function (i) {
      i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', function () { BUY.bill[i.dataset.bb] = i.value; if (i.dataset.bb === 'wholesaler') renderBuy(); else buySummary(); });
    });
    document.querySelectorAll('[data-g]').forEach(function (i) {
      i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', function () {
        const gi = +i.dataset.gi, g = BUY.groups[gi];
        g[i.dataset.g] = i.value;
        if (i.tagName === 'SELECT') return renderBuy();
        if (i.dataset.g === 'design') {
          const hint = document.getElementById('gdz' + gi); if (hint) hint.innerHTML = designHint(g);
          const dz = designOf(g.design);
          if (dz && dz.type && !g.type) { g.type = dz.type; return renderBuy(); }
        }
        const sk = document.getElementById('gsku' + gi); if (sk) sk.textContent = groupSkuHint(g);
        buySummary();
      });
      if (i.dataset.g === 'design') i.addEventListener('change', function () { renderBuy(); });
    });
    document.querySelectorAll('[data-gnew]').forEach(function (b2) {
      b2.onclick = function (e) {
        e.preventDefault();
        const others = BUY.groups.map(function (x) { return x.design; });
        BUY.groups[+b2.dataset.gnew].design = String(nextDesignNo(others)); renderBuy();
      };
    });
    document.querySelectorAll('[data-gphoto]').forEach(function (inp) {
      inp.onchange = function () { const g = BUY.groups[+inp.dataset.gphoto]; g.photo = inp.files[0] || null; g.photoUrl = g.photo ? URL.createObjectURL(g.photo) : ''; renderBuy(); };
    });
    document.querySelectorAll('[data-sz]').forEach(function (i) {
      i.addEventListener('input', function () {
        const g = BUY.groups[+i.dataset.gi];
        if (i.value === '' || num(i.value) <= 0) delete g.sizes[i.dataset.sz]; else g.sizes[i.dataset.sz] = i.value;
        const pcs = Object.keys(g.sizes).reduce(function (a, k) { return a + num(g.sizes[k]); }, 0);
        document.getElementById('gpcs' + i.dataset.gi).textContent = pcs ? '· ' + pcs + ' pcs' : '';
        buySummary();
      });
    });
    document.querySelectorAll('[data-gdel]').forEach(function (b2) { b2.onclick = function () { BUY.groups.splice(+b2.dataset.gdel, 1); renderBuy(); }; });
    document.getElementById('addGroup').onclick = function () { BUY.groups.push(newGroup(BUY.groups[BUY.groups.length - 1])); renderBuy(); setTimeout(function () { window.scrollTo(0, document.body.scrollHeight - 900); }, 50); };
    document.getElementById('newW').onclick = function (e) { e.preventDefault(); wholesalerForm(null, function (name) { BUY.bill.wholesaler = name; renderBuy(); }); };
    const bf = document.getElementById('billFile');
    if (bf) bf.onchange = function () { BUY.file = bf.files[0] || null; renderBuy(); };
    document.getElementById('saveBuy').onclick = function () { saveBuy(this); };
    buySummary();
  }
  function buyLines() {
    const lines = [];
    BUY.groups.forEach(function (g) {
      S.lists.sizes.forEach(function (sz) {
        if (num(g.sizes[sz]) > 0) lines.push({ type: g.type, design: g.design, colour: g.colour, size: sz, pieces: num(g.sizes[sz]), rate: g.rate, suggested_price: g.suggested_price, finish: g.finish, description: g.description });
      });
    });
    return lines;
  }
  function groupSkuHint(g) { return g.type && parseInt(g.design, 10) && g.colour ? skuFor(g.type, g.design, g.colour, '…') : ''; }
  function designHint(g) {
    const dz = designOf(g.design);
    if (!parseInt(g.design, 10)) return '<span class="muted">Each new print/pattern gets its own number. Tap "New no." for the next free one.</span>';
    if (!dz) return '<span class="muted">New design ' + pad4(g.design) + '</span>';
    if (g.type && dz.type && dz.type !== g.type) return '<span style="color:var(--red)">Design ' + pad4(g.design) + ' is already a ' + esc(dz.type) + '. Use "New no." for a new design.</span>';
    const have = S.stock.filter(function (st) { return st.design === pad4(g.design); });
    return '<span style="color:var(--olive)">Existing design ' + pad4(g.design) + (dz.name ? ' – ' + esc(dz.name) : '') + '</span>' + (have.length ? ' <span class="muted">· colours: ' + esc(Array.from(new Set(have.map(function (x) { return x.colour; }))).join(', ')) + '</span>' : '');
  }
  function buySummary() {
    const b = BUY.bill;
    const opening = b.wholesaler === OPENING;
    const lines = buyLines();
    let goods = 0, pcs = 0;
    lines.forEach(function (l) { goods += num(l.pieces) * num(l.rate); pcs += num(l.pieces); });
    const gst = opening ? 0 : num(b.gst), ship = opening ? 0 : num(b.shipping), oth = opening ? 0 : num(b.other);
    const claim = gstOn(b.date);
    const extra = (claim ? 0 : gst) + ship + oth;
    const pct = goods ? extra / goods : 0;
    BUY.groups.forEach(function (g, i) {
      const el = document.getElementById('ginfo' + i);
      const fin = g.finish === '' ? num(S.settings.finish_cost) : num(g.finish);
      const real = num(g.rate) * (1 + pct) + fin;
      if (el) el.textContent = num(g.rate) ? 'Real cost / pc: ' + inr(real, true) + ' (rate ' + inr(num(g.rate)) + ' + GST/shipping ' + inr(num(g.rate) * pct, true) + ' + finishing ' + inr(fin) + ')' + (num(g.suggested_price) ? '  ·  margin ' + inr(num(g.suggested_price) - real, true) : '') : '';
    });
    const total = goods + gst + ship + oth;
    const inv = opening || b.invoice_pieces === '' ? null : num(b.invoice_pieces);
    document.getElementById('buySummary').innerHTML = '<h3>Summary</h3><table class="t"><tbody>' +
      '<tr><td>Pieces</td><td class="n">' + pcs + (inv === null ? '' : inv === pcs ? ' <span class="badge green">✔ matches invoice</span>' : ' <span class="badge red">✖ invoice says ' + inv + '</span>') + '</td></tr>' +
      '<tr><td>Goods value</td><td class="n">' + inr(goods) + '</td></tr>' + (opening ? '' : '<tr><td>GST + shipping + other</td><td class="n">' + inr(gst + ship + oth) + '</td></tr>') +
      '<tr><td><b>Total cost</b></td><td class="n"><b>' + inr(total) + '</b></td></tr>' + (opening ? '' : '<tr><td>Balance to pay</td><td class="n">' + inr(total - num(b.paid)) + '</td></tr>' +
      '<tr><td class="muted small" colspan="2">' + (claim ? 'GST registered – GST is claimable, so it is not added to cost.' : 'GST is added to the cost of each piece.') + ' Extra cost spread: ' + (pct * 100).toFixed(2) + '%</td></tr>') + '</tbody></table>';
  }
  function saveBuy(btn) {
    const b = Object.assign({}, BUY.bill);
    const opening = b.wholesaler === OPENING;
    if (!b.wholesaler) return toast('Choose the wholesaler (or Opening stock)', true);
    if (opening && !b.bill_no) b.bill_no = 'OPEN-' + (b.date || today());
    if (!b.bill_no || !b.date) return toast('Bill no. and date are required', true);
    if (opening) { b.gst = 0; b.shipping = 0; b.other = 0; b.invoice_pieces = ''; }
    for (let i = 0; i < BUY.groups.length; i++) {
      const g = BUY.groups[i];
      const any = Object.keys(g.sizes).length;
      if (!g.type && !any) continue;
      if (!g.type) return toast('Item ' + (i + 1) + ': choose the clothing type', true);
      if (!parseInt(g.design, 10)) return toast('Item ' + (i + 1) + ': enter the design no. (tap "New no.")', true);
      if (!g.colour) return toast('Item ' + (i + 1) + ': choose the colour', true);
      const dz = designOf(g.design);
      if (dz && dz.type && dz.type !== g.type) return toast('Item ' + (i + 1) + ': design ' + pad4(g.design) + ' is already a ' + dz.type, true);
      for (let j = 0; j < i; j++) {
        const o = BUY.groups[j];
        if (pad4(o.design) === pad4(g.design) && o.colour === g.colour) return toast('Items ' + (j + 1) + ' and ' + (i + 1) + ' are the same design and colour – put the sizes in one item', true);
        if (pad4(o.design) === pad4(g.design) && o.type !== g.type) return toast('Items ' + (j + 1) + ' and ' + (i + 1) + ' use design ' + pad4(g.design) + ' for two different types', true);
      }
      if (!num(g.rate)) return toast('Item ' + (i + 1) + ': enter the rate per piece', true);
      if (!any) return toast('Item ' + (i + 1) + ': enter pieces for at least one size', true);
    }
    const lines = buyLines();
    if (!lines.length) return toast('Enter at least one item with pieces', true);
    if (opening) b.paid = lines.reduce(function (a, l) { return a + num(l.pieces) * num(l.rate); }, 0);
    const file = BUY.file;
    const photos = BUY.groups.filter(function (g) { return g.photo && parseInt(g.design, 10); });
    busyBtn(btn, 'Saving…', async function () {
      const r = await api('savePurchase', { bill: b, lines: lines }, 'write');
      let fileMsg = '';
      for (let i = 0; i < photos.length; i++) {
        btn.innerHTML = 'Uploading photo ' + (i + 1) + ' of ' + photos.length + '…';
        try { const enc = await encodeFile(photos[i].photo, 900); await api('uploadDesignPhoto', Object.assign({ design_no: pad4(photos[i].design), type: photos[i].type }, enc), 'write'); }
        catch (e) { fileMsg += '<br><span style="color:var(--red)">Photo for design ' + pad4(photos[i].design) + ' not saved (' + esc(e.message) + ') – add it later from Stock.</span>'; }
      }
      if (file && !opening) {
        try { const enc = await encodeFile(file); await api('attachBillFile', Object.assign({ bill_key: r.bill_key }, enc), 'write'); fileMsg = '<br>Bill file saved to Google Drive.'; }
        catch (e) { fileMsg = '<br><span style="color:var(--red)">Bill file could not be saved (' + esc(e.message) + '). You can attach it later from Purchase Bills.</span>'; }
      }
      BUY = newBuy();
      await afterWrite();
      modal('<h3>Purchase saved ✔</h3><p>Stock and real cost per piece are updated.' + fileMsg + '</p><div class="btn-row"><button class="btn" id="goLbl">Print barcode labels</button><button class="btn light" id="goDone">Done</button></div>');
      document.getElementById('goLbl').onclick = function () { closeModal(); location.hash = '#/barcodes/bill/' + encodeURIComponent(r.bill_key); };
      document.getElementById('goDone').onclick = function () { closeModal(); location.hash = '#/purchases'; };
    });
  }
  /** Photos are shrunk to max 1600 px before upload (fast on mobile data); PDFs are sent as they are. */
  function encodeFile(file, maxPx) {
    return new Promise(function (resolve, reject) {
      if (file.size > 15 * 1024 * 1024) return reject(new Error('file is larger than 15 MB'));
      const rd = new FileReader();
      rd.onerror = function () { reject(new Error('could not read file')); };
      if (/^image\//.test(file.type)) {
        rd.onload = function () {
          const img = new Image();
          img.onload = function () {
            const scale = Math.min(1, (maxPx || 1600) / Math.max(img.width, img.height));
            const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            resolve({ name: file.name.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1] });
          };
          img.onerror = function () { reject(new Error('unsupported image')); };
          img.src = rd.result;
        };
      } else rd.onload = function () { resolve({ name: file.name, mime: file.type || 'application/pdf', data: String(rd.result).split(',')[1] }); };
      rd.readAsDataURL(file);
    });
  }

  /* ================= PURCHASE BILLS ================= */
  route('purchases', 'Purchase Bills', function () {
    const list = S.purchases;
    $view.innerHTML = '<div class="card"><ul class="list">' + (list.length ? list.map(function (b, i) {
      return '<li data-i="' + i + '"><div class="spacer"><div class="t">' + esc(b.bill_no) + ' · ' + esc(b.wholesaler) + (b.bill_file ? ' &#128206;' : '') + '</div><div class="muted small">' + fdate(b.date) + ' · ' + b.pieces + ' pcs' +
        (b.pieces_ok === false ? ' · <span style="color:var(--red)">pieces don\'t match invoice</span>' : '') + '</div></div><div class="right"><b>' + inr(b.total) + '</b><div>' +
        (b.balance <= 0 ? '<span class="badge green">Paid</span>' : b.paid > 0 ? '<span class="badge amber">Due ' + inr(b.balance) + '</span>' : '<span class="badge red">Due ' + inr(b.balance) + '</span>') + '</div></div></li>';
    }).join('') : '<div class="empty">No purchase bills yet</div>') + '</ul></div>';
    document.querySelectorAll('[data-i]').forEach(function (li) { li.onclick = function () { purchaseDetail(list[+li.dataset.i]); }; });
  }, 'more');
  function purchaseDetail(b) {
    modal('<h3>' + esc(b.bill_no) + ' · ' + esc(b.wholesaler) + '</h3><div class="muted small">' + fdate(b.date) + (b.created_by ? ' · entered by ' + esc(b.created_by) : '') + '</div>' +
      '<table class="t" style="margin-top:8px"><thead><tr><th>Code</th><th class="n">Pcs</th><th class="n">Rate</th><th class="n">Real cost</th></tr></thead><tbody>' +
      b.lines.map(function (l) { return '<tr><td class="code">' + esc(l.code) + '</td><td class="n">' + l.pieces + '</td><td class="n">' + inr(l.rate) + '</td><td class="n">' + inr(l.real_cost, true) + '</td></tr>'; }).join('') +
      '</tbody></table><table class="t"><tbody><tr><td>Goods</td><td class="n">' + inr(b.goods) + '</td></tr><tr><td>GST</td><td class="n">' + inr(b.gst) + '</td></tr><tr><td>Shipping</td><td class="n">' + inr(b.shipping) + '</td></tr><tr><td>Other</td><td class="n">' + inr(b.other) + '</td></tr>' +
      '<tr><td><b>Total</b></td><td class="n"><b>' + inr(b.total) + '</b></td></tr><tr><td>Balance</td><td class="n">' + inr(b.balance) + '</td></tr></tbody></table>' +
      '<div class="attach" style="margin-top:10px"><span style="font-size:22px">&#128206;</span><div class="spacer small">' + (b.bill_file ? '<a href="' + esc(b.bill_file) + '" target="_blank">Open bill file</a>' : 'No bill file attached') + '</div>' +
      '<label class="btn light" style="padding:8px 12px" id="pdAttachLbl">' + (b.bill_file ? 'Replace' : 'Attach') + '<input type="file" id="pdFile" accept="image/*,application/pdf"></label></div>' +
      '<label class="f" style="margin-top:10px">Amount paid (₹)<input id="pdPaid" type="number" inputmode="decimal" value="' + esc(b.paid) + '"></label>' +
      '<div class="btn-row"><button class="btn" id="pdSave">Update paid</button><button class="btn light" id="pdLbl">Print labels</button></div>' +
      '<div class="btn-row" style="margin-top:8px"><button class="btn danger" id="pdDel">Delete bill</button><button class="btn light" id="pdClose">Close</button></div>');
    document.getElementById('pdClose').onclick = closeModal;
    document.getElementById('pdFile').onchange = function () {
      const f = this.files[0]; if (!f) return;
      busyBtn(document.getElementById('pdAttachLbl'), 'Uploading…', async function () {
        const enc = await encodeFile(f); await api('attachBillFile', Object.assign({ bill_key: b.bill_key }, enc), 'write'); await afterWrite(); closeModal(); toast('Bill file saved'); render();
      });
    };
    document.getElementById('pdSave').onclick = function () { busyBtn(this, 'Saving…', async function () { await api('updatePurchasePaid', { bill_key: b.bill_key, paid: val('pdPaid') }, 'write'); await afterWrite(); closeModal(); toast('Updated'); render(); }); };
    document.getElementById('pdLbl').onclick = function () { closeModal(); location.hash = '#/barcodes/bill/' + encodeURIComponent(b.bill_key); };
    document.getElementById('pdDel').onclick = function () {
      confirmBox('Delete purchase bill ' + b.bill_no + '? Its pieces are removed from stock.', 'Delete', function (btn) {
        busyBtn(btn, 'Deleting…', async function () { await api('deletePurchase', { bill_key: b.bill_key }, 'write'); await afterWrite(); closeModal(); toast('Deleted'); render(); });
      });
    };
  }

  /* ================= BARCODE LABELS (Mini 84 or 48 per A4) ================= */
  const LABEL_LAYOUTS = {
    mini: { name: 'Mini – 84 per A4 (3.4 × 2.05 cm)', cols: 6, rows: 14, w: 34, h: 20.5, cls: 'mini' },
    std: { name: 'Standard – 48 per A4 (5.2 × 2.4 cm)', cols: 4, rows: 12, w: 52, h: 24, cls: 'std' }
  };
  route('barcodes', 'Barcode Labels', function (mode, key) {
    let rows = [];
    const purchases = S.purchases;
    if (mode === 'bill' && key) {
      const b = purchases.find(function (p) { return p.bill_key === decodeURIComponent(key); });
      if (b) rows = b.lines.map(function (l) { return { code: l.code, n: l.pieces }; });
    } else if (mode === 'code' && key) rows = [{ code: decodeURIComponent(key), n: 1 }];
    let layout = LABEL_LAYOUTS[LS.get('labelsize', 'mini')] ? LS.get('labelsize', 'mini') : 'mini';
    let kind = LABEL_KINDS[LS.get('labelkind', 'qr')] ? LS.get('labelkind', 'qr') : 'qr';
    function totals() { const L = LABEL_LAYOUTS[layout]; const t = rows.reduce(function (a, r) { return a + num(r.n); }, 0); return t + ' labels · ' + Math.ceil(t / (L.cols * L.rows)) + ' A4 sheet(s)'; }
    function draw() {
      document.getElementById('bcRows').innerHTML = rows.map(function (r, i) {
        const st = stockOf(r.code) || {};
        return '<div class="cart-item" style="grid-template-columns:minmax(0,1fr) 76px 36px"><div><span class="code">' + esc(r.code) + '</span> <span class="muted small">' + esc(itemLabel(st) || '?') + ' · ' + inr(st.suggested_price) + '</span></div>' +
          '<input type="number" inputmode="numeric" data-bn="' + i + '" value="' + esc(r.n) + '"><button class="x-btn" data-bd="' + i + '">&times;</button></div>';
      }).join('') || '<div class="empty">Choose a purchase bill or add codes</div>';
      document.getElementById('bcTotal').textContent = totals();
      document.querySelectorAll('[data-bn]').forEach(function (i) { i.addEventListener('input', function () { rows[+i.dataset.bn].n = i.value; document.getElementById('bcTotal').textContent = totals(); }); });
      document.querySelectorAll('[data-bd]').forEach(function (b) { b.onclick = function () { rows.splice(+b.dataset.bd, 1); draw(); }; });
    }
    $view.innerHTML = '<div class="card"><h3>What to print</h3><label class="f">From a purchase bill<select id="bcBill">' +
      opts(purchases.map(function (p) { return { value: p.bill_key, label: p.bill_no + ' · ' + p.wholesaler + ' (' + p.pieces + ' pcs)' }; }), mode === 'bill' ? decodeURIComponent(key || '') : '', 'Choose a bill…') + '</select></label>' +
      '<div class="row"><select id="bcCode">' + opts(S.stock.map(function (s) { return s.code; }), '', 'Add a single code…') + '</select><button class="btn light" id="bcAdd">Add</button></div>' +
      '<div class="grid2" style="margin-top:10px"><label class="f">Label size<select id="bcSize">' + opts(Object.keys(LABEL_LAYOUTS).map(function (k) { return { value: k, label: LABEL_LAYOUTS[k].name }; }), layout) + '</select></label>' +
      '<label class="f">Code type<select id="bcKind">' + opts(Object.keys(LABEL_KINDS).map(function (k) { return { value: k, label: LABEL_KINDS[k] }; }), kind) + '</select></label></div>' +
      '<div id="bcPrev" class="bc-prev"></div></div>' +
      '<div class="card"><h3>Labels <span class="muted" id="bcTotal"></span></h3><div id="bcRows"></div></div>' +
      '<button class="btn block big" id="bcPrint">&#128424; Print labels</button>' +
      '<p class="muted small center">Print from the <b>laptop</b>: Scale <b>100% / Default</b>, Margins <b>None</b>, "Fit to page" off. Each sheet has a <b>5 cm check line</b> at the top – measure it; if it isn\'t 5 cm the printer scaled the page.</p>';
    document.getElementById('bcBill').onchange = function (e) { const b = purchases.find(function (p) { return p.bill_key === e.target.value; }); rows = b ? b.lines.map(function (l) { return { code: l.code, n: l.pieces }; }) : []; draw(); };
    document.getElementById('bcAdd').onclick = function () { const c = val('bcCode'); if (c) { rows.push({ code: c, n: 1 }); draw(); } };
    function preview() {
      const c = rows.length ? rows[0].code : (S.stock[0] ? S.stock[0].code : 'SK-0001-RD-M');
      const L = LABEL_LAYOUTS[layout];
      document.getElementById('bcPrev').innerHTML = '<div class="muted small">Preview (actual size on paper: ' + (L.w / 10) + ' × ' + (L.h / 10) + ' cm)</div><div class="bc-sheet ' + L.cls + ' preview"><div class="bc-grid" style="grid-template-columns:' + L.w + 'mm;grid-template-rows:' + L.h + 'mm">' + labelCell(c, kind) + '</div></div>';
    }
    document.getElementById('bcSize').onchange = function (e) { layout = e.target.value; LS.set('labelsize', layout); document.getElementById('bcTotal').textContent = totals(); preview(); };
    document.getElementById('bcKind').onchange = function (e) { kind = e.target.value; LS.set('labelkind', kind); preview(); };
    document.getElementById('bcPrint').onclick = function () {
      const codes = [];
      rows.forEach(function (r) { for (let i = 0; i < num(r.n); i++) codes.push(r.code); });
      if (!codes.length) return toast('Nothing to print', true);
      printHtml(barcodeSheets(codes, LABEL_LAYOUTS[layout], kind), 'barcodes');
    };
    draw(); preview();
  }, 'more');
  const LABEL_KINDS = { qr: 'QR code (best – scans easily with the phone)', c128: 'Barcode Code 128 (Standard size + USB scanner)' };
  function barcodeSvg(code) {
    try {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(el, code, { format: 'CODE128', displayValue: false, margin: 0, height: 40, width: 2 });
      el.setAttribute('preserveAspectRatio', 'none');
      return el.outerHTML;
    } catch (e) { return '<div>' + esc(code) + '</div>'; }
  }
  /** QR code as a crisp SVG (one square per module). */
  function qrSvg(code) {
    try {
      const q = qrcode(0, 'M'); q.addData(code); q.make();
      const n = q.getModuleCount(); let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
      return '<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ' + (n + 2) + ' ' + (n + 2) + '" shape-rendering="crispEdges"><path d="' + d + '" fill="#000"/></svg>';
    } catch (e) { return '<div>' + esc(code) + '</div>'; }
  }
  const svgCache = {};
  function labelCell(c, kind) {
    const st = stockOf(c) || {};
    const parts = String(c).split('-');
    const isNew = parts.length === 4;
    if (kind === 'qr') {
      const k = 'q' + c; if (!svgCache[k]) svgCache[k] = qrSvg(c);
      return '<div class="bcl qrl">' + svgCache[k] + '<div class="qt"><div class="q1">' + esc(isNew ? parts[0] + '-' + parts[1] : parts[0]) + '</div>' +
        '<div class="q2">' + esc(st.colour || (isNew ? parts[2] : '')) + '</div><div class="q3">' + esc(st.size || parts[parts.length - 1]) + '</div><div class="q4">' + inr(st.suggested_price) + '</div></div></div>';
    }
    const k = 'b' + c; if (!svgCache[k]) svgCache[k] = barcodeSvg(c);
    return '<div class="bcl"><div class="n">' + esc(isNew ? (st.type || parts[0]) + ' · ' + (st.colour || parts[2]) : parts[0] + ' · ' + (st.size || '')) + '</div>' + svgCache[k] + '<div class="c">' + esc(c) + ' ' + inr(st.suggested_price) + '</div></div>';
  }
  function barcodeSheets(codes, L, kind) {
    let html = '';
    const per = L.cols * L.rows;
    const grid = 'grid-template-columns:repeat(' + L.cols + ',' + L.w + 'mm);grid-template-rows:repeat(' + L.rows + ',' + L.h + 'mm)';
    for (let p = 0; p < codes.length; p += per) {
      html += '<div class="bc-sheet ' + L.cls + '"><div class="bc-check"><span class="line"></span><span>&larr; this line must measure exactly 5 cm (if not: print at 100%, margins None)</span></div><div class="bc-grid" style="' + grid + '">';
      for (let i = p; i < p + per; i++) {
        const c = codes[i];
        if (!c) { html += '<div class="bcl"></div>'; continue; }
        html += labelCell(c, kind);
      }
      html += '</div></div>';
    }
    return html;
  }

  /* ================= CUSTOMERS ================= */
  route('customers', 'Customers', function () {
    let q = '';
    function draw() {
      const ql = q.toLowerCase(), qd = q.replace(/\D/g, '');
      const rows = S.customers.filter(function (c) { return !ql || String(c.name).toLowerCase().indexOf(ql) >= 0 || (qd && String(c.phone).indexOf(qd) >= 0); });
      document.getElementById('custRows').innerHTML = rows.length ? rows.map(function (c) {
        return '<li data-ph="' + esc(c.phone) + '"><div class="spacer"><div class="t">' + esc(c.name) + '</div><div class="muted small">' + esc(c.phone) + ' · ' + esc(c.city || 'no city') + '</div></div><div class="right"><b>' + inr(c.spent) + '</b><div class="muted small">' + c.orders + ' orders</div></div></li>';
      }).join('') : '<div class="empty">No customers yet – they are added automatically when you make a sale</div>';
      document.querySelectorAll('#custRows [data-ph]').forEach(function (li) { li.onclick = function () { customerForm(S.customers.find(function (c) { return String(c.phone) === li.dataset.ph; })); }; });
    }
    $view.innerHTML = '<div class="card"><input id="cq" placeholder="Search name or phone"></div><div class="card"><ul class="list" id="custRows"></ul></div>';
    document.getElementById('cq').addEventListener('input', function (e) { q = e.target.value.trim(); draw(); });
    draw();
  }, 'more');
  function customerForm(c) {
    modal('<h3>Customer</h3><div class="grid2"><label class="f">Name<input id="cfN" value="' + esc(c.name) + '"></label><label class="f">Phone<input id="cfP" type="tel" value="' + esc(c.phone) + '"></label></div>' +
      '<label class="f">Address<input id="cfA" value="' + esc(c.address) + '"></label><div class="grid3"><label class="f">City<input id="cfC" value="' + esc(c.city) + '"></label><label class="f">PIN<input id="cfPin" value="' + esc(c.pin) + '"></label><label class="f">State<input id="cfS" value="' + esc(c.state) + '"></label></div>' +
      '<label class="f">Notes<input id="cfNo" value="' + esc(c.notes) + '"></label><p class="muted small">' + c.orders + ' orders · ' + inr(c.spent) + ' spent' + (c.last_order ? ' · last ' + fdate(c.last_order) : '') + '</p>' +
      '<div class="btn-row"><a class="btn light" href="https://wa.me/91' + normPhone(c.phone) + '" target="_blank">WhatsApp</a><button class="btn" id="cfSave">Save</button></div>');
    document.getElementById('cfSave').onclick = function () {
      busyBtn(this, 'Saving…', async function () {
        await api('saveCustomer', { original_phone: c.phone, customer: { name: val('cfN'), phone: val('cfP'), address: val('cfA'), city: val('cfC'), state: val('cfS'), pin: val('cfPin'), notes: val('cfNo') } }, 'write');
        await afterWrite(); closeModal(); toast('Saved'); render();
      });
    };
  }

  /* ================= WHOLESALERS ================= */
  route('wholesalers', 'Wholesalers', function () {
    const pb = S.purchases;
    $view.innerHTML = '<button class="btn block" id="wAdd" style="margin-bottom:12px">+ Add wholesaler</button><div class="card"><ul class="list">' + (S.wholesalers.length ? S.wholesalers.map(function (w, i) {
      const mine = pb.filter(function (b) { return b.wholesaler === w.name; });
      const spent = mine.reduce(function (a, b) { return a + b.total; }, 0), due = mine.reduce(function (a, b) { return a + Math.max(0, b.balance); }, 0);
      return '<li data-i="' + i + '"><div class="spacer"><div class="t">' + esc(w.name) + '</div><div class="muted small">' + esc(w.city) + ' · ' + mine.length + ' bills' + (w.phone ? ' · ' + esc(w.phone) : '') + '</div></div><div class="right"><b>' + inr(spent) + '</b><div>' + (due > 0 ? '<span class="badge red">Due ' + inr(due) + '</span>' : '') + '</div></div></li>';
    }).join('') : '<div class="empty">No wholesalers yet</div>') + '</ul></div>';
    document.getElementById('wAdd').onclick = function () { wholesalerForm(null, function () { render(); }); };
    document.querySelectorAll('[data-i]').forEach(function (li) { li.onclick = function () { wholesalerForm(S.wholesalers[+li.dataset.i], function () { render(); }); }; });
  }, 'more');
  function wholesalerForm(w, done) {
    w = w || {};
    const f = [['name', 'Name *'], ['contact', 'Contact person'], ['phone', 'Phone / WhatsApp'], ['email', 'Email'], ['address', 'Address'], ['city', 'City'], ['gstin', 'GSTIN'], ['terms', 'Payment terms'], ['returns', 'Return policy'], ['sells', 'What they sell']];
    modal('<h3>' + (w.name ? 'Edit wholesaler' : 'New wholesaler') + '</h3>' + f.map(function (x) { return '<label class="f">' + x[1] + '<input data-w="' + x[0] + '" value="' + esc(w[x[0]]) + '"></label>'; }).join('') +
      '<div class="btn-row"><button class="btn light" id="wfC">Cancel</button><button class="btn" id="wfS">Save</button></div>');
    document.getElementById('wfC').onclick = closeModal;
    document.getElementById('wfS').onclick = function () {
      const o = {}; document.querySelectorAll('[data-w]').forEach(function (i) { o[i.dataset.w] = i.value.trim(); });
      if (!o.name) return toast('Name is required', true);
      busyBtn(this, 'Saving…', async function () { await api('saveWholesaler', { wholesaler: o, original_name: w.name }, 'write'); await afterWrite(); closeModal(); toast('Saved'); if (done) done(o.name); });
    };
  }

  /* ================= REPORTS ================= */
  let reportPeriod = 'month', reportFrom = '', reportTo = '';
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function periodRange(p) {
    const now = new Date(); const t = ymd(now);
    if (p === 'today') return [t, t, 'Today'];
    if (p === 'week') { const d = new Date(now); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return [ymd(d), t, 'This week']; }
    if (p === 'month') return [t.slice(0, 8) + '01', t, 'This month'];
    if (p === 'lastmonth') { const a = new Date(now.getFullYear(), now.getMonth() - 1, 1), b = new Date(now.getFullYear(), now.getMonth(), 0); return [ymd(a), ymd(b), 'Last month']; }
    if (p === 'fy') { const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; return [y + '-04-01', t, 'This financial year']; }
    if (p === 'custom') return [reportFrom || t.slice(0, 8) + '01', reportTo || t, 'Custom'];
    const ds = S.sales.map(function (b) { return String(b.date); }).sort();
    return [ds[0] || t, ds[ds.length - 1] || t, 'All time'];
  }
  function buildReport(from, to) {
    const bills = S.sales.filter(function (b) { return String(b.date) >= from && String(b.date) <= to; });
    const R = { bills: bills, orders: bills.length, pieces: 0, returned: 0, sales: 0, discounts: 0, profit: 0, revenue: 0, delivery: 0, gst: 0, courier: 0, packing: 0, ship: 0,
      days: {}, types: {}, sizes: {}, items: {}, channels: {}, customers: {}, designs: {}, colours: {} };
    const add = function (map, k, o) { const m = map[k] || (map[k] = { key: k, pieces: 0, sales: 0, profit: 0, orders: 0 }); Object.keys(o).forEach(function (x) { m[x] += o[x]; }); return m; };
    bills.forEach(function (b) {
      R.delivery += b.delivery; R.courier += b.courier_cost || 0; R.packing += b.pack_cost || 0; R.ship += b.ship_net || 0; R.profit += b.ship_net || 0;
      add(R.days, b.date, { orders: 1, profit: b.ship_net || 0 }); add(R.channels, b.channel || 'Unknown', { orders: 1 });
      const c = add(R.customers, b.phone, { orders: 1 }); c.name = b.name;
      b.items.forEach(function (i) {
        if (i.returned) { R.returned++; return; }
        const v = { pieces: 1, sales: i.price, profit: i.profit };
        R.pieces++; R.sales += i.price; R.discounts += i.discount; R.profit += i.profit; R.revenue += i.revenue; R.gst += i.gst;
        add(R.days, b.date, v); add(R.types, i.type || '?', v); add(R.sizes, i.size || '?', v); add(R.channels, b.channel || 'Unknown', v);
        add(R.customers, b.phone, v); const it = add(R.items, i.code, v); it.type = i.type; it.size = i.size; it.colour = i.colour;
        const dk = designKey(i.code); if (dk) { const dd = add(R.designs, dk, v); dd.type = i.type; }
        if (i.colour) add(R.colours, i.colour, v);
      });
    });
    // slow movers: in stock, no sale in the last 30 days (all-time data)
    const lastSale = {};
    S.sales.forEach(function (b) { b.items.forEach(function (i) { if (!i.returned && (!lastSale[i.code] || b.date > lastSale[i.code])) lastSale[i.code] = b.date; }); });
    const cut = ymd(new Date(Date.now() - 30 * 86400000));
    R.slow = S.stock.filter(function (s) { return s.in_stock > 0 && (!lastSale[s.code] || lastSale[s.code] < cut); })
      .map(function (s) { return { code: s.code, type: s.type, colour: s.colour, size: s.size, in_stock: s.in_stock, last: lastSale[s.code] || '' }; })
      .sort(function (a, b) { return b.in_stock - a.in_stock; });
    const list = function (m, by) { return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b[by] - a[by]; }); };
    R.dayList = Object.keys(R.days).sort().reverse().map(function (k) { return R.days[k]; });
    R.typeList = list(R.types, 'sales'); R.sizeList = list(R.sizes, 'pieces'); R.itemList = list(R.items, 'pieces');
    R.channelList = list(R.channels, 'sales'); R.customerList = list(R.customers, 'sales');
    R.designList = list(R.designs, 'pieces'); R.colourList = list(R.colours, 'pieces');
    return R;
  }
  function tbl(head, rows) {
    return '<table class="t"><thead><tr>' + head.map(function (h, i) { return '<th' + (i ? ' class="n"' : '') + '>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (i ? ' class="n"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + head.length + '" class="muted">No data</td></tr>') + '</tbody></table>';
  }
  route('reports', 'Reports', function () {
    const pr = periodRange(reportPeriod);
    const R = buildReport(pr[0], pr[1]);
    const chips = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['fy', 'This FY'], ['all', 'All'], ['custom', 'Custom']];
    const k = function (v, l) { return '<div class="kpi"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; };
    let html = '<div class="card"><div class="chips">' + chips.map(function (c) { return '<span class="chip' + (reportPeriod === c[0] ? ' on' : '') + '" data-p="' + c[0] + '">' + c[1] + '</span>'; }).join('') + '</div>' +
      (reportPeriod === 'custom' ? '<div class="grid2"><label class="f">From<input type="date" id="rFrom" value="' + esc(pr[0]) + '"></label><label class="f">To<input type="date" id="rTo" value="' + esc(pr[1]) + '"></label></div>' : '') +
      '<div class="muted small">' + esc(pr[2]) + (reportPeriod === 'all' ? '' : ': ' + fdate(pr[0]) + ' to ' + fdate(pr[1])) + '</div></div>';
    html += '<div class="kpis">' + k(inr(R.sales), 'Sales') + k(inr(R.profit), 'Profit (' + (R.revenue ? (R.profit / R.revenue * 100).toFixed(1) : '0') + '%)') +
      k(R.orders, 'Orders') + k(R.pieces, 'Pieces sold') + k(inr(R.orders ? R.sales / R.orders : 0), 'Avg order value') + k(inr(R.discounts), 'Discounts') +
      k(R.returned, 'Returned pcs') + k(inr(R.ship), 'Shipping net') + '</div>' +
      '<p class="muted small" style="margin:-4px 0 12px">Shipping net = delivery collected ' + inr(R.delivery) + ' − courier paid ' + inr(R.courier) + ' − packing ' + inr(R.packing) + '. Profit includes it.</p>';
    html += '<div class="btn-row" style="margin-bottom:12px"><button class="btn" id="rXls">&#11015; Download Excel</button><button class="btn light" id="rGst">GST report</button></div>';
    html += '<div class="card"><h3>Day-wise</h3>' + tbl(['Date', 'Orders', 'Pcs', 'Sales', 'Profit'], R.dayList.map(function (d) { return [fdate(d.key), d.orders, d.pieces, inr(d.sales), inr(d.profit)]; })) + '</div>';
    html += '<div class="card"><h3>By clothing type</h3>' + tbl(['Type', 'Pcs', 'Sales', 'Profit'], R.typeList.map(function (d) { return [esc(d.key), d.pieces, inr(d.sales), inr(d.profit)]; })) + '</div>';
    html += '<div class="card"><h3>By size</h3>' + tbl(['Size', 'Pcs', 'Sales'], R.sizeList.map(function (d) { return [esc(d.key), d.pieces, inr(d.sales)]; })) + '</div>';
    html += '<div class="card"><h3>Best designs</h3>' + tbl(['Design', 'Pcs', 'Sales', 'Profit'], R.designList.slice(0, 10).map(function (d) { const dz = designOf(d.key.split('-')[1]); return ['<div class="row" style="gap:8px">' + thumb(dz && dz.photo, 'sm') + '<span><span class="code">' + esc(d.key) + '</span><div class="muted small">' + esc(d.type || '') + '</div></span></div>', d.pieces, inr(d.sales), inr(d.profit)]; })) + '</div>';
    html += '<div class="card"><h3>By colour</h3>' + tbl(['Colour', 'Pcs', 'Sales'], R.colourList.map(function (d) { return [esc(d.key), d.pieces, inr(d.sales)]; })) + '</div>';
    html += '<div class="card"><h3>Top 10 best sellers (SKU)</h3>' + tbl(['Item', 'Pcs', 'Sales'], R.itemList.slice(0, 10).map(function (d) { return ['<span class="code">' + esc(d.key) + '</span><div class="muted small">' + esc(itemLabel(d)) + '</div>', d.pieces, inr(d.sales)]; })) + '</div>';
    html += '<div class="card"><h3>Slow movers <span class="muted small">in stock, no sale in 30 days</span></h3>' + tbl(['Item', 'In stock', 'Last sold'], R.slow.slice(0, 15).map(function (d) { return ['<span class="code">' + esc(d.code) + '</span><div class="muted small">' + esc(itemLabel(d)) + '</div>', d.in_stock, d.last ? fdate(d.last) : 'never']; })) + '</div>';
    html += '<div class="card"><h3>By channel</h3>' + tbl(['Channel', 'Orders', 'Pcs', 'Sales'], R.channelList.map(function (d) { return [esc(d.key), d.orders, d.pieces, inr(d.sales)]; })) + '</div>';
    html += '<div class="card"><h3>Top customers</h3>' + tbl(['Customer', 'Orders', 'Spent'], R.customerList.slice(0, 10).map(function (d) { return [esc(d.name) + '<div class="muted small">' + esc(d.key) + '</div>', d.orders, inr(d.sales)]; })) + '</div>';
    $view.innerHTML = html;
    document.querySelectorAll('[data-p]').forEach(function (c) { c.onclick = function () { reportPeriod = c.dataset.p; show('reports', []); }; });
    ['rFrom', 'rTo'].forEach(function (id) { const e = document.getElementById(id); if (e) e.onchange = function () { reportFrom = val('rFrom'); reportTo = val('rTo'); show('reports', []); }; });
    document.getElementById('rXls').onclick = function () { downloadReport(R, pr); };
    document.getElementById('rGst').onclick = function () { location.hash = '#/gst'; };
  }, 'more');
  function downloadReport(R, pr) {
    if (typeof XLSX === 'undefined') return toast('Excel tool not loaded – check internet', true);
    const wb = XLSX.utils.book_new();
    const sh = function (name, rows) { XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No data' }]), name); };
    sh('Summary', [{ Period: pr[2], From: pr[0], To: pr[1], Orders: R.orders, 'Pieces sold': R.pieces, 'Returned pcs': R.returned, 'Sales (₹)': R.sales,
      'Discounts (₹)': R.discounts, 'Delivery collected (₹)': R.delivery, 'Courier paid (₹)': R.courier, 'Packing (₹)': R.packing, 'Shipping net (₹)': Math.round(R.ship * 100) / 100, 'GST in sales (₹)': Math.round(R.gst * 100) / 100, 'Profit (₹)': Math.round(R.profit * 100) / 100 }]);
    sh('Day-wise', R.dayList.map(function (d) { return { Date: d.key, Orders: d.orders, Pieces: d.pieces, 'Sales (₹)': d.sales, 'Profit (₹)': Math.round(d.profit * 100) / 100 }; }));
    sh('By type', R.typeList.map(function (d) { return { Type: d.key, Pieces: d.pieces, 'Sales (₹)': d.sales, 'Profit (₹)': Math.round(d.profit * 100) / 100 }; }));
    sh('By size', R.sizeList.map(function (d) { return { Size: d.key, Pieces: d.pieces, 'Sales (₹)': d.sales }; }));
    sh('Items', R.itemList.map(function (d) { return { Code: d.key, Type: d.type, Colour: d.colour || '', Size: d.size, Pieces: d.pieces, 'Sales (₹)': d.sales, 'Profit (₹)': Math.round(d.profit * 100) / 100 }; }));
    sh('By design', R.designList.map(function (d) { return { Design: d.key, Type: d.type, Pieces: d.pieces, 'Sales (₹)': d.sales, 'Profit (₹)': Math.round(d.profit * 100) / 100 }; }));
    sh('By colour', R.colourList.map(function (d) { return { Colour: d.key, Pieces: d.pieces, 'Sales (₹)': d.sales }; }));
    sh('Slow movers', R.slow.map(function (d) { return { Code: d.code, Type: d.type, Size: d.size, 'In stock': d.in_stock, 'Last sold': d.last || 'never' }; }));
    sh('Channels', R.channelList.map(function (d) { return { Channel: d.key, Orders: d.orders, Pieces: d.pieces, 'Sales (₹)': d.sales }; }));
    sh('Customers', R.customerList.map(function (d) { return { Name: d.name, Phone: d.key, Orders: d.orders, 'Spent (₹)': d.sales }; }));
    const lines = [];
    R.bills.forEach(function (b) { b.items.forEach(function (i) { lines.push({ 'Bill No': b.bill_no, Date: b.date, Customer: b.name, Phone: b.phone, Channel: b.channel, Order: b.order_type, Payment: b.payment, Code: i.code, Type: i.type, Colour: i.colour || '', Size: i.size, 'Price (₹)': i.price, 'Discount (₹)': i.discount, 'GST (₹)': i.gst, 'Cost (₹)': i.cost, 'Profit (₹)': i.profit, Returned: i.returned ? 'Yes' : '', 'Sold by': b.sold_by }); }); });
    sh('All sales lines', lines);
    XLSX.writeFile(wb, 'Avantikaar_Sales_Report_' + pr[0] + '_to_' + pr[1] + '.xlsx');
  }

  /* ================= GST REPORT (month-wise) ================= */
  function gstMonths() {
    const m = {};
    const get = function (k) { return m[k] || (m[k] = { month: k, taxable: {}, cgst: 0, sgst: 0, igst: 0, out: 0, credit: 0, invoices: 0 }); };
    S.sales.forEach(function (b) {
      if (!b.tax_invoice) return;
      const g = get(String(b.date).slice(0, 7)); g.invoices++;
      b.items.forEach(function (i) { if (i.returned) return; const r = i.gst_rate || 0; g.taxable[r] = (g.taxable[r] || 0) + i.taxable; g.cgst += i.cgst; g.sgst += i.sgst; g.igst += i.igst; g.out += i.gst; });
    });
    S.purchases.forEach(function (p) { if (p.gst_claimable && p.gst) get(String(p.date).slice(0, 7)).credit += p.gst; });
    return Object.keys(m).sort().reverse().map(function (k) { const g = m[k]; g.net = g.out - g.credit; return g; });
  }
  route('gst', 'GST Report', function () {
    const on = S.settings.gst_registered === 'Yes';
    const rows = gstMonths();
    const r2 = function (v) { return inr(v, true); };
    const rates = {}; rows.forEach(function (g) { Object.keys(g.taxable).forEach(function (r) { rates[r] = 1; }); });
    const rateKeys = Object.keys(rates).sort(function (a, b) { return a - b; });
    let html = (on ? '' : '<div class="card" style="background:var(--amber-l)"><b>GST is switched off.</b><p class="small" style="margin:4px 0 0">This report fills in once you set GST registered = Yes in Settings. Until then there is nothing to report.</p></div>');
    html += '<div class="card"><h3>Month-wise GST</h3>' + tbl(['Month'].concat(rateKeys.map(function (r) { return 'Taxable ' + r + '%'; })).concat(['CGST', 'SGST', 'IGST', 'Output GST', 'Purchase credit', 'Net payable']),
      rows.map(function (g) { return [fmonth(g.month)].concat(rateKeys.map(function (r) { return r2(g.taxable[r] || 0); })).concat([r2(g.cgst), r2(g.sgst), r2(g.igst), r2(g.out), r2(g.credit), '<b>' + r2(Math.max(0, g.net)) + '</b>']); })) +
      '<p class="muted small">Net payable = GST collected on sales − GST credit on purchase bills (dated on/after registration). A negative month carries forward as credit. Please verify with your CA before filing.</p></div>' +
      '<button class="btn block" id="gXls">&#11015; Download GST report (Excel)</button>';
    $view.innerHTML = '<div style="overflow-x:auto">' + html + '</div>';
    document.getElementById('gXls').onclick = function () {
      if (typeof XLSX === 'undefined') return toast('Excel tool not loaded – check internet', true);
      const wb = XLSX.utils.book_new();
      const data = rows.map(function (g) { const o = { Month: g.month, Invoices: g.invoices }; rateKeys.forEach(function (r) { o['Taxable ' + r + '% (₹)'] = Math.round((g.taxable[r] || 0) * 100) / 100; });
        o['CGST (₹)'] = Math.round(g.cgst * 100) / 100; o['SGST (₹)'] = Math.round(g.sgst * 100) / 100; o['IGST (₹)'] = Math.round(g.igst * 100) / 100;
        o['Output GST (₹)'] = Math.round(g.out * 100) / 100; o['Purchase credit (₹)'] = Math.round(g.credit * 100) / 100; o['Net (₹)'] = Math.round(g.net * 100) / 100; return o; });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.length ? data : [{ Note: 'No GST invoices yet' }]), 'GST month-wise');
      const inv = [];
      S.sales.forEach(function (b) { if (!b.tax_invoice) return; b.items.forEach(function (i) { if (i.returned) return; inv.push({ 'Invoice No': b.bill_no, Date: b.date, Customer: b.name, 'Place of supply': b.place_of_supply, HSN: i.hsn, Item: i.type + ' ' + i.size, 'Taxable (₹)': i.taxable, 'GST %': i.gst_rate, 'CGST (₹)': i.cgst, 'SGST (₹)': i.sgst, 'IGST (₹)': i.igst, 'Total (₹)': i.price }); }); });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(inv.length ? inv : [{ Note: 'No GST invoices yet' }]), 'Invoice lines');
      XLSX.writeFile(wb, 'Avantikaar_GST_Report.xlsx');
    };
  }, 'more');

  /* ================= MORE ================= */
  route('more', 'More', function () {
    const t = function (h, b, s) { return '<a href="' + h + '"><b>' + b + '</b><span>' + s + '</span></a>'; };
    $view.innerHTML = verBanner() + '<div class="more-grid">' + t('#/reports', 'Reports', 'Sales, best sellers, GST, Excel') + t('#/sales', 'Sales & Bills', 'Reprint bills, labels, returns') + t('#/customers', 'Customers', 'Search, orders, spend') +
      t('#/purchases', 'Purchase Bills', 'Payments due, bill files') + t('#/barcodes', 'Barcode Labels', 'Print sticker sheets') +
      t('#/wholesalers', 'Wholesalers', 'Contacts and totals') + t('#/settings', 'Settings', 'Business, GST, lists') +
      t('#/import', 'Import', 'SKU Master Excel (all lots)') + t('#/setup', 'Connection', 'App link, PIN, your name') + '</div>' +
      '<p class="muted small center" style="margin-top:16px">Signed in as <b>' + esc(LS.get('user', '')) + '</b></p>' +
      '<div class="ver">App v' + APP_VERSION + ' · Backend v' + esc(S.version || '1.0') + (S.version && S.version !== APP_VERSION ? ' <b style="color:var(--red)">– update the backend</b>' : '') + '</div>';
  });

  /* ================= SETTINGS ================= */
  route('settings', 'Settings', function () {
    const s = S.settings;
    const f = function (k, l, type) { return '<label class="f">' + l + '<input data-s="' + k + '" ' + (type ? 'type="' + type + '"' : '') + ' value="' + esc(s[k]) + '"></label>'; };
    $view.innerHTML = '<div class="card"><h3>Business details</h3>' + f('business_name', 'Business name') + f('tagline', 'Tagline') + f('city', 'City / State') + f('whatsapp', 'WhatsApp') + f('instagram', 'Instagram') +
      f('footer', 'Bill footer (policy)') + f('thanks', 'Thank-you line') + '</div>' +
      '<div class="card"><h3>GST</h3><label class="f">GST registered?<select data-s="gst_registered">' + opts(['No', 'Yes'], s.gst_registered) + '</select></label>' +
      f('gst_date', 'Registration date', 'date') + '<div class="grid2">' + f('gstin', 'Your GSTIN') + f('home_state', 'Your state') + '</div>' +
      '<div class="grid3">' + f('gst_limit', 'Price limit (₹)', 'number') +
      '<label class="f">GST % up to limit<input data-s="gst_low" type="number" inputmode="decimal" value="' + esc(pctVal(s.gst_low)) + '"></label>' +
      '<label class="f">GST % above limit<input data-s="gst_high" type="number" inputmode="decimal" value="' + esc(pctVal(s.gst_high)) + '"></label></div>' +
      '<p class="muted small">Type rates as %, e.g. 5 and 18. Bills dated on/after the registration date become "TAX INVOICE" with CGST + SGST (customers in your state) or IGST (other states).</p></div>' +
      '<div class="card"><h3>Costs</h3><div class="grid2">' + f('finish_cost', 'Label + tag + stitching per piece (₹)', 'number') + f('pack_cost', 'Packing per online order (₹)', 'number') + '</div>' +
      '<p class="muted small">Label/tag/stitching is added to every piece\'s cost (you can type a different amount per item on New Purchase). Packing is taken off the profit of each online order, together with the courier you pay.</p></div>' +
      '<div class="card"><h3>Other</h3><div class="grid2">' + f('low_stock', 'Low-stock alert at (pcs)', 'number') + f('next_bill_no', 'Next bill number', 'number') + '</div></div>' +
      '<button class="btn block big" id="setSave">Save settings</button>' +
      '<div class="card" style="margin-top:12px"><h3>Drop-down lists</h3><label class="f">Clothing types – one per line as <b>Name, CODE, HSN</b><textarea id="lTypes" rows="8">' + esc(S.lists.types.map(function (t) { return t.type + ', ' + t.code + (t.hsn ? ', ' + t.hsn : ''); }).join('\n')) + '</textarea></label>' +
      '<p class="muted small" style="margin-top:-6px">HSN codes are printed on GST invoices – confirm them with your CA.</p>' +
      '<label class="f">Colours – one per line as <b>Name, CODE</b> (2 letters)<textarea id="lCols" rows="6">' + esc((S.lists.colours || []).map(function (c) { return c.colour + ', ' + c.code; }).join('\n')) + '</textarea></label>' +
      '<label class="f">Sizes – separated by commas<textarea id="lSizes" rows="2">' + esc(S.lists.sizes.join(', ')) + '</textarea></label>' +
      '<label class="f">Sales channels – one per line<textarea id="lCh" rows="5">' + esc(S.lists.channels.join('\n')) + '</textarea></label>' +
      '<p class="muted small">Keep these the same as the Lists sheet of the SKU Master Excel. Don\'t change the code of a type or colour that already has stock – its labels would stop matching.</p><button class="btn block" id="listSave">Save lists</button></div>';
    document.getElementById('setSave').onclick = function () {
      const o = {}; document.querySelectorAll('[data-s]').forEach(function (i) { o[i.dataset.s] = i.value; });
      busyBtn(this, 'Saving…', async function () { await api('saveSettings', { settings: o }, 'write'); await afterWrite(); toast('Settings saved'); });
    };
    document.getElementById('listSave').onclick = function () {
      const types = val('lTypes').split('\n').map(function (l) { const p = l.split(','); return { type: (p[0] || '').trim(), code: (p[1] || '').trim().toUpperCase(), hsn: (p[2] || '').trim() }; }).filter(function (t) { return t.type; });
      const sizes = val('lSizes').split(',').map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean);
      const ch = val('lCh').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      const cols = val('lCols').split('\n').map(function (l) { const p = l.split(','); return { colour: (p[0] || '').trim(), code: (p[1] || '').trim().toUpperCase() }; }).filter(function (c) { return c.colour; });
      if (cols.some(function (c) { return !/^[A-Z]{2}$/.test(c.code); })) return toast('Each colour needs a 2-letter code, e.g. Red, RD', true);
      busyBtn(this, 'Saving…', async function () { await api('saveLists', { types: types, sizes: sizes, channels: ch, colours: cols }, 'write'); await afterWrite(); toast('Lists saved'); });
    };
  }, 'more');

  /* ================= IMPORT ================= */
  route('import', 'Import', function () {
    $view.innerHTML = '<div class="card"><h3>SKU Master (Excel)</h3><p class="muted">Your stock list – Category, Design No., Colour, Size, Stock and photos. Photos placed in the cells are saved to Google Drive. You\'ll see a preview before anything is saved.</p>' +
      '<a class="btn light block" href="Avantikaar_SKU_Master.xlsx" download>&#11015; Download empty SKU Master</a>' +
      '<label class="btn block" style="margin-top:8px">Choose SKU Master file<input type="file" id="kf" accept=".xlsx" hidden></label><div id="kPrev" style="margin-top:12px"></div></div>' +
      '<div class="card"><h3>Purchase template (Excel)</h3><p class="muted">Best for big bills. Fill one row per clothing type + size, then choose the file here. You\'ll see a preview before anything is saved.</p>' +
      '<a class="btn light block" href="Avantikaar_Purchase_Template.xlsx" download>&#11015; Download empty template</a>' +
      '<label class="btn block" style="margin-top:8px">Choose filled template<input type="file" id="tf" accept=".xlsx" hidden></label><div id="tPrev" style="margin-top:12px"></div></div>' +
      '<div class="card"><h3>Excel tracker v5</h3><p class="muted">Bring in wholesalers, purchases and sales from Avantikaar_Tracker_v5.xlsx. Bills already in the app are skipped.</p>' +
      '<label class="row small"><input type="checkbox" id="skipDummy" checked> Skip rows marked DUMMY</label>' +
      '<label class="btn light block" style="margin-top:8px">Choose tracker file<input type="file" id="xf" accept=".xlsx" hidden></label><div id="xPrev" style="margin-top:12px"></div></div>';
    document.getElementById('tf').onchange = function (e) { readXlsx(e.target.files[0], function (wb) { previewTemplate(wb); }); };
    document.getElementById('kf').onchange = function (e) {
      const f = e.target.files[0]; if (!f) return;
      document.getElementById('kPrev').innerHTML = '<div class="center"><div class="spinner" style="margin:10px auto"></div><p class="muted">Reading ' + esc(f.name) + '…</p></div>';
      readXlsx(f, function (wb) {
        try { const d = parseSkuMaster(wb); if (d.hasLots) previewLots(d); else previewSkuMaster(d); }
        catch (err) { document.getElementById('kPrev').innerHTML = '<div class="card" style="border-color:var(--red)"><b style="color:var(--red)">Could not read this file:</b> ' + esc(err.message) + '</div>'; }
      }, { bookFiles: true });
    };
    document.getElementById('xf').onchange = function (e) {
      readXlsx(e.target.files[0], function (wb) {
        const data = parseTracker(wb, document.getElementById('skipDummy').checked);
        document.getElementById('xPrev').innerHTML = '<table class="t"><tbody><tr><td>Wholesalers</td><td class="n">' + data.wholesalers.length + '</td></tr><tr><td>Purchase bills</td><td class="n">' + data.purchases.length + '</td></tr>' +
          '<tr><td>Sale bills</td><td class="n">' + data.sales.length + '</td></tr></tbody></table><button class="btn block" id="xGo" style="margin-top:10px">Import now</button>';
        document.getElementById('xGo').onclick = function () { doImport(this, data); };
      });
    };
  }, 'more');
  function readXlsx(file, cb, extra) {
    if (!file) return;
    if (typeof XLSX === 'undefined') return toast('Excel reader not loaded – check internet', true);
    const rd = new FileReader();
    rd.onload = function () { try { cb(XLSX.read(rd.result, Object.assign({ type: 'array', cellDates: true }, extra || {}))); } catch (err) { toast('Could not read file: ' + err.message, true); } };
    rd.readAsArrayBuffer(file);
  }
  function doImport(btn, data) {
    busyBtn(btn, 'Importing…', async function () {
      const r = await api('importData', data, 'write');
      await afterWrite();
      modal('<h3>Import done ✔</h3><p>Wholesalers: ' + r.wholesalers + '<br>Purchase bills: ' + r.purchases + '<br>Sale bills: ' + r.sales + '<br>New customers: ' + r.customers + '<br>Skipped (already present): ' + r.skipped + '</p><button class="btn block" id="impOk">OK</button>');
      document.getElementById('impOk').onclick = function () { closeModal(); location.hash = '#/stock'; };
    });
  }
  function previewTemplate(wb) {
    const data = parseTracker(wb, true);
    data.sales = [];
    const knownW = {}; S.wholesalers.forEach(function (w) { knownW[w.name.toLowerCase()] = true; });
    const newW = {};
    data.purchases.forEach(function (p) { if (!knownW[p.bill.wholesaler.toLowerCase()]) newW[p.bill.wholesaler] = true; });
    data.wholesalers = Object.keys(newW).map(function (n) { return { name: n }; });
    const types = {}; S.lists.types.forEach(function (t) { types[t.type] = true; });
    const sizes = {}; S.lists.sizes.forEach(function (s) { sizes[String(s).toUpperCase()] = true; });
    const problems = [];
    let html = '';
    data.purchases.forEach(function (p) {
      let goods = 0, pcs = 0;
      p.lines.forEach(function (l) {
        goods += num(l.pieces) * num(l.rate); pcs += num(l.pieces);
        if (!types[l.type]) problems.push('Bill ' + p.bill.bill_no + ': unknown clothing type "' + l.type + '" – add it in Settings first');
        if (!sizes[String(l.size).toUpperCase()]) problems.push('Bill ' + p.bill.bill_no + ': unknown size "' + l.size + '"');
        if (!num(l.rate)) problems.push('Bill ' + p.bill.bill_no + ': rate missing for ' + l.type + ' ' + l.size);
      });
      if (!p.bill.date) problems.push('Bill ' + p.bill.bill_no + ': date missing');
      const extra = num(p.bill.gst) + num(p.bill.shipping) + num(p.bill.other);
      const inv = p.bill.invoice_pieces === '' ? null : num(p.bill.invoice_pieces);
      html += '<div class="pline"><b>' + esc(p.bill.bill_no) + ' · ' + esc(p.bill.wholesaler) + '</b> ' + (newW[p.bill.wholesaler] ? '<span class="badge amber">new wholesaler</span>' : '') +
        '<div class="muted small">' + fdate(p.bill.date) + ' · ' + p.lines.length + ' lines · ' + pcs + ' pcs' + (inv === null ? '' : inv === pcs ? ' <span class="badge green">✔ matches invoice</span>' : ' <span class="badge red">✖ invoice says ' + inv + '</span>') + '</div>' +
        '<div class="small">Goods ' + inr(goods) + ' + extra ' + inr(extra) + ' = <b>' + inr(goods + extra) + '</b> · extra spread ' + (goods ? (extra / goods * 100).toFixed(2) : '0') + '%</div></div>';
    });
    if (!data.purchases.length) problems.push('No purchase rows found. Fill the "Purchases" sheet from row 3 (row 2 is an example).');
    document.getElementById('tPrev').innerHTML = html + (problems.length ? '<div class="card" style="border-color:var(--red)"><b style="color:var(--red)">Fix these first:</b><ul class="small">' + problems.slice(0, 12).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div>'
      : '<button class="btn block big" id="tGo">Import ' + data.purchases.length + ' bill(s)</button>');
    const go = document.getElementById('tGo'); if (go) go.onclick = function () { doImport(this, data); };
  }
  /* ---------- SKU Master import ---------- */
  function zipBytes(wb, p) {
    const f = wb.files && (wb.files[p] || wb.files['/' + p]);
    if (!f) return null;
    const c = f.content;
    if (c instanceof Uint8Array) return c;
    if (typeof c === 'string') { const u = new Uint8Array(c.length); for (let i = 0; i < c.length; i++) u[i] = c.charCodeAt(i) & 255; return u; }
    if (c && c.length !== undefined) return new Uint8Array(c);
    return null;
  }
  function zipText(wb, p) { const b = zipBytes(wb, p); return b ? new TextDecoder('utf-8').decode(b) : ''; }
  function zipResolve(base, target) {
    if (target.charAt(0) === '/') return target.slice(1);
    const parts = base.split('/'); parts.pop();
    target.split('/').forEach(function (x) { if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x); });
    return parts.join('/');
  }
  function relsOf(wb, p) {
    const dir = p.split('/'); const file = dir.pop();
    const xml = zipText(wb, dir.concat(['_rels', file + '.rels']).join('/'));
    const m = {}; const re = /<Relationship\b([^>]*)>/g; let x;
    while ((x = re.exec(xml))) { const id = /\bId="([^"]+)"/.exec(x[1]), t = /\bTarget="([^"]+)"/.exec(x[1]); if (id && t) m[id[1]] = zipResolve(p, t[1]); }
    return m;
  }
  /** Finds photos in the sheet: pictures placed IN cells (Excel 365) and floating pictures. Returns { excelRow: zipPath }. */
  function sheetPhotos(wb, sheetName) {
    const out = {};
    if (!wb.files) return out;
    const wbx = zipText(wb, 'xl/workbook.xml'), wrels = relsOf(wb, 'xl/workbook.xml');
    let sheetPath = '';
    const re = /<sheet\b([^>]*)\/?>/g; let x;
    while ((x = re.exec(wbx))) { const n = /\bname="([^"]*)"/.exec(x[1]), id = /\br:id="([^"]+)"/.exec(x[1]); if (n && id && n[1].replace(/&amp;/g, '&') === sheetName) sheetPath = wrels[id[1]]; }
    if (!sheetPath) return out;
    const sx = zipText(wb, sheetPath);
    // 1) pictures in cells: <c r="D5" vm="3"> -> metadata -> rich value -> image
    const meta = zipText(wb, 'xl/metadata.xml');
    if (meta && /vm="/.test(sx)) {
      const vmBlock = (/<valueMetadata[^>]*>([\s\S]*?)<\/valueMetadata>/.exec(meta) || [])[1] || '';
      const vmList = []; const re2 = /<bk>([\s\S]*?)<\/bk>/g; let b;
      while ((b = re2.exec(vmBlock))) { const v = /<rc\b[^>]*\bv="(\d+)"/.exec(b[1]); vmList.push(v ? +v[1] : -1); }
      const rvb = []; const re3 = /<xlrd:rvb\b[^>]*\bi="(\d+)"/g; while ((b = re3.exec(meta))) rvb.push(+b[1]);
      const struct = zipText(wb, 'xl/richData/rdrichvaluestructure.xml');
      const structs = []; const re4 = /<s\b[^>]*>([\s\S]*?)<\/s>/g;
      while ((b = re4.exec(struct))) { const keys = []; const re5 = /<k\b[^>]*\bn="([^"]+)"/g; let k; while ((k = re5.exec(b[1]))) keys.push(k[1]); structs.push(keys); }
      const rvx = zipText(wb, 'xl/richData/rdrichvalue.xml');
      const rvs = []; const re6 = /<rv\b[^>]*\bs="(\d+)"[^>]*>([\s\S]*?)<\/rv>/g;
      while ((b = re6.exec(rvx))) { const vals = []; const re7 = /<v\b[^>]*>([^<]*)<\/v>/g; let v; while ((v = re7.exec(b[2]))) vals.push(v[1]); const keys = structs[+b[1]] || []; const ki = Math.max(0, keys.indexOf('_rvRel:LocalImageIdentifier')); rvs.push(parseInt(vals[ki], 10)); }
      const relx = zipText(wb, 'xl/richData/richValueRel.xml');
      const relIds = []; const re8 = /<rel\b[^>]*\br:id="([^"]+)"/g; while ((b = re8.exec(relx))) relIds.push(b[1]);
      const rrels = relsOf(wb, 'xl/richData/richValueRel.xml');
      const re9 = /<c\b([^>]*)>/g;
      while ((b = re9.exec(sx))) {
        const r = /\br="[A-Z]+(\d+)"/.exec(b[1]), vm = /\bvm="(\d+)"/.exec(b[1]);
        if (!r || !vm) continue;
        const fm = vmList[+vm[1] - 1]; const rv = rvs[rvb[fm]]; const target = rrels[relIds[rv]];
        if (target && !out[+r[1]]) out[+r[1]] = target;
      }
    }
    // 2) floating pictures: drawing anchors -> row
    const srels = relsOf(wb, sheetPath);
    Object.keys(srels).forEach(function (id) {
      const dp = srels[id];
      if (!/drawings\/[^/]+\.xml$/.test(dp)) return;
      const dx = zipText(wb, dp), drels = relsOf(wb, dp);
      const re10 = /<xdr:(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g; let a;
      while ((a = re10.exec(dx))) {
        const row = /<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(a[0]), emb = /r:embed="([^"]+)"/.exec(a[0]);
        if (row && emb && drels[emb[1]] && !out[+row[1] + 1]) out[+row[1] + 1] = drels[emb[1]];
      }
    });
    return out;
  }
  function parseSkuMaster(wb) {
    const name = wb.SheetNames.find(function (n) { return /sku\s*master/i.test(n); }) || wb.SheetNames.find(function (n) {
      const ws = wb.Sheets[n]; const r = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' })[0] || []; return r.some(function (c) { return /categor/i.test(c); }) && r.some(function (c) { return /design/i.test(c); });
    });
    if (!name) throw new Error('No "SKU Master" sheet found');
    const ws = wb.Sheets[name];
    const first = XLSX.utils.decode_range(ws['!ref'] || 'A1').s.r;
    const all = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const head = (all[0] || []).map(function (h) { return String(h).replace(/\s+/g, ' ').trim(); });
    const col = function (re, not) { return head.findIndex(function (h) { return re.test(h) && !(not && not.test(h)); }); };
    const C = { type: col(/categor/i), design: col(/design|pattern/i), colour: col(/colou?r/i), size: col(/^size/i), qty: col(/qty|quantity|stock/i, /total/i), sku: col(/sku/i), lot: col(/^lot\b|bill\s*no/i) };
    ['type', 'design', 'colour', 'size', 'qty'].forEach(function (k) { if (C[k] < 0) throw new Error('Column "' + { type: 'Category', design: 'Pattern / Design No.', colour: 'Colour', size: 'Size', qty: 'Stock (Qty)' }[k] + '" not found in row 1'); });
    const types = {}; S.lists.types.forEach(function (t) { types[t.type.toLowerCase()] = t.type; });
    const cols = {}; (S.lists.colours || []).forEach(function (c) { cols[c.colour.toLowerCase()] = c.colour; });
    const sizes = {}; S.lists.sizes.forEach(function (z) { sizes[String(z).toUpperCase()] = true; });
    const photosByRow = sheetPhotos(wb, name);
    const rows = [], skipped = [], notes = [];
    const bySku = {}, designType = {}, photos = {};
    for (let i = 1; i < all.length; i++) {
      const r = all[i], xr = first + i + 1;
      const g = function (k) { const v = r[C[k]]; return v === null || v === undefined ? '' : String(v).trim(); };
      const typeIn = g('type'), dIn = g('design'), cIn = g('colour'), zIn = g('size').toUpperCase(), qIn = g('qty');
      const lot = C.lot >= 0 ? g('lot').replace(/\.0$/, '') : '';
      if (!typeIn && !dIn && !cIn && !zIn && !qIn) continue;
      const miss = [];
      if (!typeIn) miss.push('Category'); if (!parseInt(dIn, 10)) miss.push('Design No.'); if (!cIn) miss.push('Colour'); if (!zIn) miss.push('Size'); if (!(num(qIn) > 0)) miss.push(C.lot >= 0 ? 'Qty bought' : 'Stock');
      if (C.lot >= 0 && !lot) miss.push('Lot / Bill No.');
      if (miss.length) { skipped.push({ row: xr, why: 'missing ' + miss.join(', '), label: [typeIn, dIn ? pad4(dIn) : '', cIn].filter(Boolean).join(' · ') }); continue; }
      const type = types[typeIn.toLowerCase()], colour = cols[cIn.toLowerCase()];
      if (!type) { skipped.push({ row: xr, why: 'category "' + typeIn + '" is not in the app – add it in Settings → Drop-down lists' }); continue; }
      if (!colour) { skipped.push({ row: xr, why: 'colour "' + cIn + '" is not in the app – add it in Settings → Drop-down lists' }); continue; }
      const design = pad4(dIn);
      const known = designOf(design);
      if (known && known.type && known.type !== type) { skipped.push({ row: xr, why: 'design ' + design + ' is already a ' + known.type + ' in the app' }); continue; }
      if (designType[design] && designType[design] !== type) { skipped.push({ row: xr, why: 'design ' + design + ' is used for both ' + designType[design] + ' and ' + type + ' in the Excel' }); continue; }
      designType[design] = type;
      if (!sizes[zIn]) notes.push('Row ' + xr + ': size ' + zIn + ' is not in the app\'s size list (it will still be saved)');
      const sku = skuFor(type, design, colour, zIn);
      const xs = C.sku >= 0 ? g('sku').toUpperCase() : '';
      if (xs && xs !== sku) notes.push('Row ' + xr + ': Excel shows ' + xs + ', the app will use ' + sku + ' (check the Lists sheet codes)');
      if (photosByRow[xr] && !photos[design]) photos[design] = photosByRow[xr];
      const key = lot + '|' + sku;
      if (bySku[key]) { bySku[key].pieces += num(qIn); notes.push('Row ' + xr + ': ' + sku + ' appears more than once' + (lot ? ' in lot ' + lot : '') + ' – quantities added together'); continue; }
      const line = { row: xr, lot: lot, type: type, design: design, colour: colour, size: zIn, pieces: num(qIn), code: sku };
      bySku[key] = line; rows.push(line);
    }
    const photoBytes = {};
    Object.keys(photos).forEach(function (d) { const b = zipBytes(wb, photos[d]); if (b) photoBytes[d] = { bytes: b, name: photos[d].split('/').pop() }; });
    return { sheet: name, rows: rows, skipped: skipped, notes: notes, photos: photoBytes, hasLots: C.lot >= 0 };
  }
  function previewSkuMaster(data) {
    const el = document.getElementById('kPrev');
    const rows = data.rows;
    const pcs = rows.reduce(function (a, l) { return a + l.pieces; }, 0);
    const designs = Array.from(new Set(rows.map(function (l) { return l.design; })));
    const typeList = Array.from(new Set(rows.map(function (l) { return l.type; })));
    const nPhotos = designs.filter(function (d) { return data.photos[d]; }).length;
    const state = { target: '', replace: true, rates: {}, newBill: { bill_no: '', date: today(), wholesaler: '', gst: '', shipping: '', other: '', paid: '', invoice_pieces: '' }, photos: true };
    // best guess: the latest bill that still has old-style codes
    const oldStyle = S.purchases.find(function (p) { return p.lines.some(function (l) { return String(l.code).split('-').length < 4; }); });
    state.target = oldStyle ? oldStyle.bill_key : 'new';
    function prefill() {
      const b = S.purchases.find(function (p) { return p.bill_key === state.target; });
      typeList.forEach(function (t) {
        const r = state.rates[t] || (state.rates[t] = { rate: '', price: '' });
        const l = b && b.lines.find(function (x) { return x.type === t; });
        const st = S.stock.filter(function (x) { return x.type === t; }).pop();
        if (r.rate === '') r.rate = l ? l.rate : '';
        if (r.price === '') r.price = l && l.suggested_price ? l.suggested_price : (st ? st.suggested_price || '' : '');
      });
    }
    function draw() {
      prefill();
      const b = S.purchases.find(function (p) { return p.bill_key === state.target; });
      const existing = {}; S.stock.forEach(function (st) { if (st.bought > 0) existing[st.code] = st; });
      const inBill = {}; if (b) b.lines.forEach(function (l) { inBill[l.code] = true; });
      const again = rows.filter(function (l) { return existing[l.code] && !(b && state.replace && inBill[l.code]); });
      const oldLines = b ? b.lines : [];
      const oldSold = b && state.replace ? oldLines.reduce(function (a, l) { const st = stockOf(l.code); return a + (st && rows.every(function (x) { return x.code !== l.code; }) ? st.sold : 0); }, 0) : 0;
      let h = '<div class="pline"><b>' + rows.length + ' SKUs · ' + pcs + ' pcs · ' + designs.length + ' designs · ' + nPhotos + ' photos</b><div class="muted small">Sheet "' + esc(data.sheet) + '" · ' +
        typeList.map(function (t) { const n = rows.filter(function (l) { return l.type === t; }).reduce(function (a, l) { return a + l.pieces; }, 0); return esc(t) + ' ' + n + ' pcs'; }).join(' · ') + '</div></div>';
      if (data.skipped.length) h += '<div class="pline" style="border-color:#E0B44B;background:#FFF9EA"><b>' + data.skipped.length + ' row(s) will be skipped</b> – fill them in the Excel and import again later:<ul class="small" style="margin:6px 0 0;padding-left:18px">' +
        data.skipped.slice(0, 15).map(function (x) { return '<li>Row ' + x.row + (x.label ? ' (' + esc(x.label) + ')' : '') + ': ' + esc(x.why) + '</li>'; }).join('') + (data.skipped.length > 15 ? '<li>…and ' + (data.skipped.length - 15) + ' more</li>' : '') + '</ul></div>';
      if (data.notes.length) h += '<div class="pline"><ul class="small" style="margin:0;padding-left:18px">' + data.notes.slice(0, 8).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
      h += '<details class="pline"><summary class="small"><b>See all ' + rows.length + ' SKUs</b></summary><table class="t imp-table"><thead><tr><th>Photo</th><th>SKU</th><th class="n">Pcs</th></tr></thead><tbody>' +
        rows.map(function (l) { return '<tr><td>' + (data.photos[l.design] ? '&#128247;' : '') + '</td><td><span class="code">' + esc(l.code) + '</span><div class="muted small">' + esc(itemLabel(l)) + '</div></td><td class="n">' + l.pieces + '</td></tr>'; }).join('') + '</tbody></table></details>';
      h += '<label class="f">Add this stock to<select id="kT">' + opts(S.purchases.map(function (p) { return { value: p.bill_key, label: 'Bill ' + p.bill_no + ' · ' + p.wholesaler + ' (' + p.pieces + ' pcs)' }; })
        .concat([{ value: 'new', label: '+ New purchase bill' }, { value: 'opening', label: 'Opening stock (no bill)' }]), state.target) + '</select></label>';
      if (b) {
        h += '<label class="row small" style="align-items:flex-start"><input type="checkbox" id="kRep"' + (state.replace ? ' checked' : '') + '> <span>Replace this bill\'s current items (' + oldLines.length + ' lines, ' + b.pieces + ' pcs: ' +
          esc(oldLines.slice(0, 6).map(function (l) { return l.code; }).join(', ')) + (oldLines.length > 6 ? '…' : '') + ') with these SKUs. GST, shipping and paid amount stay as they are.</span></label>';
        if (b.invoice_pieces !== null && b.invoice_pieces !== undefined && b.invoice_pieces !== '') h += '<p class="small muted" style="margin:4px 0">Invoice says ' + b.invoice_pieces + ' pcs; the Excel has ' + pcs + ' pcs' + (+b.invoice_pieces === pcs ? ' ✔' : ' – the bill will show "pieces don\'t match" until all rows are filled') + '.</p>';
        if (oldSold > 0) h += '<p class="small" style="color:var(--red)">' + oldSold + ' piece(s) of the old codes were already sold. Those sales stay on the old codes and will show as minus stock.</p>';
      } else if (state.target === 'new') {
        const nb = state.newBill;
        h += '<div class="grid2"><label class="f">Bill / Invoice no. *<input data-kb="bill_no" value="' + esc(nb.bill_no) + '"></label><label class="f">Bill date *<input type="date" data-kb="date" value="' + esc(nb.date) + '"></label></div>' +
          '<label class="f">Wholesaler *<select data-kb="wholesaler">' + opts(S.wholesalers.filter(function (w) { return w.name !== OPENING; }).map(function (w) { return w.name; }), nb.wholesaler, 'Choose…') + '</select></label>' +
          '<div class="grid3"><label class="f">GST (₹)<input type="number" data-kb="gst" value="' + esc(nb.gst) + '"></label><label class="f">Shipping (₹)<input type="number" data-kb="shipping" value="' + esc(nb.shipping) + '"></label><label class="f">Other (₹)<input type="number" data-kb="other" value="' + esc(nb.other) + '"></label></div>' +
          '<div class="grid2"><label class="f">Amount paid (₹)<input type="number" data-kb="paid" value="' + esc(nb.paid) + '"></label><label class="f">Total pcs on invoice<input type="number" data-kb="invoice_pieces" value="' + esc(nb.invoice_pieces) + '"></label></div>' +
          '<p class="muted small">New wholesaler? Add it first in More → Wholesalers.</p>';
      } else h += '<p class="muted small">Stock you already have, without a bill. Enter your cost per piece below.</p>';
      if (again.length) h += '<p class="small" style="color:var(--red)">' + again.length + ' of these SKUs already have stock in the app (e.g. ' + esc(again.slice(0, 3).map(function (l) { return l.code; }).join(', ')) + '). Importing adds their pieces again.</p>';
      h += '<table class="t imp-table" style="margin-top:6px"><thead><tr><th>Category</th><th>' + (state.target === 'opening' ? 'Cost' : 'Rate') + ' / pc ₹ *</th><th>Selling price ₹</th></tr></thead><tbody>' +
        typeList.map(function (t) { const r = state.rates[t]; return '<tr><td>' + esc(t) + '</td><td><input type="number" inputmode="decimal" data-kr="' + esc(t) + '" data-kf="rate" value="' + esc(r.rate) + '"></td><td><input type="number" inputmode="decimal" data-kr="' + esc(t) + '" data-kf="price" value="' + esc(r.price) + '"></td></tr>'; }).join('') + '</tbody></table>';
      if (nPhotos) h += '<label class="row small"><input type="checkbox" id="kPh"' + (state.photos ? ' checked' : '') + '> Save the ' + nPhotos + ' design photos to Google Drive (replaces a design\'s old photo)</label>';
      h += rows.length ? '<button class="btn block big" id="kGo" style="margin-top:10px">Import ' + rows.length + ' SKUs (' + pcs + ' pcs)</button>' : '<div class="empty">No complete rows to import</div>';
      el.innerHTML = h;
      document.getElementById('kT').onchange = function (e) { state.target = e.target.value; draw(); };
      const kr = document.getElementById('kRep'); if (kr) kr.onchange = function (e) { state.replace = e.target.checked; draw(); };
      const kp = document.getElementById('kPh'); if (kp) kp.onchange = function (e) { state.photos = e.target.checked; };
      document.querySelectorAll('[data-kb]').forEach(function (i) { i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', function () { state.newBill[i.dataset.kb] = i.value; }); });
      document.querySelectorAll('[data-kr]').forEach(function (i) { i.addEventListener('input', function () { state.rates[i.dataset.kr][i.dataset.kf] = i.value; }); });
      const go = document.getElementById('kGo'); if (go) go.onclick = function () { importSkuMaster(this, data, state); };
    }
    draw();
  }
  function importSkuMaster(btn, data, state) {
    const lines = data.rows.map(function (l) { const r = state.rates[l.type]; return { type: l.type, design: l.design, colour: l.colour, size: l.size, pieces: l.pieces, rate: num(r.rate), suggested_price: num(r.price), description: '' }; });
    const noRate = Object.keys(state.rates).filter(function (t) { return !num(state.rates[t].rate); });
    if (noRate.length) return toast('Enter the rate per piece for ' + noRate.join(', '), true);
    let bill;
    const b = S.purchases.find(function (p) { return p.bill_key === state.target; });
    if (b) {
      bill = { bill_no: b.bill_no, date: b.date, wholesaler: b.wholesaler, gst: b.gst, shipping: b.shipping, other: b.other, paid: b.paid, invoice_pieces: b.invoice_pieces === null ? '' : b.invoice_pieces, notes: b.notes };
      if (!state.replace) {
        const merged = {};
        b.lines.map(function (l) { return { type: l.type, design: l.design, colour: l.colour, size: l.size, pieces: l.pieces, rate: l.rate, suggested_price: l.suggested_price, description: l.description, code: l.code }; })
          .concat(lines.map(function (l) { return Object.assign({ code: skuFor(l.type, l.design, l.colour, l.size) }, l); }))
          .forEach(function (l) { if (merged[l.code]) merged[l.code].pieces += l.pieces; else merged[l.code] = l; });
        lines.length = 0; Object.keys(merged).forEach(function (k) { lines.push(merged[k]); });
      }
    } else if (state.target === 'new') {
      bill = Object.assign({}, state.newBill);
      if (!bill.bill_no || !bill.date || !bill.wholesaler) return toast('Enter bill no., date and wholesaler', true);
      if (S.purchases.some(function (p) { return p.bill_key === bill.bill_no.trim() + '|' + bill.wholesaler; })) return toast('This bill is already in the app – choose it from the list instead', true);
    } else {
      bill = { bill_no: 'OPEN-' + today(), date: today(), wholesaler: OPENING, gst: 0, shipping: 0, other: 0, invoice_pieces: '', notes: 'SKU Master import' };
      bill.paid = lines.reduce(function (a, l) { return a + l.pieces * l.rate; }, 0);
      let n = 1; while (S.purchases.some(function (p) { return p.bill_key === bill.bill_no + '|' + OPENING; })) bill.bill_no = 'OPEN-' + today() + '-' + (++n);
    }
    const photoDesigns = state.photos ? Object.keys(data.photos).filter(function (d) { return data.rows.some(function (l) { return l.design === d; }); }) : [];
    busyBtn(btn, 'Saving stock…', async function () {
      const r = await api('savePurchase', { bill: bill, lines: lines, replace: !!b }, 'write');
      let ok = 0; const failed = [];
      for (let i = 0; i < photoDesigns.length; i++) {
        const d = photoDesigns[i], p = data.photos[d];
        btn.innerHTML = 'Saving photo ' + (i + 1) + ' of ' + photoDesigns.length + '…';
        try {
          const mime = /\.png$/i.test(p.name) ? 'image/png' : 'image/jpeg';
          const enc = await encodeFile(new File([p.bytes], p.name, { type: mime }), 900);
          await api('uploadDesignPhoto', Object.assign({ design_no: d, type: data.rows.find(function (l) { return l.design === d; }).type }, enc), 'write');
          ok++;
        } catch (e) { failed.push(d); }
      }
      await afterWrite();
      const pcs = lines.reduce(function (a, l) { return a + num(l.pieces); }, 0);
      modal('<h3>Import done ✔</h3><p>' + lines.length + ' SKUs · ' + pcs + ' pcs saved on bill <b>' + esc(bill.bill_no) + '</b>.' + (photoDesigns.length ? '<br>Photos saved: ' + ok + ' of ' + photoDesigns.length : '') +
        (failed.length ? '<br><span style="color:var(--red)">Photo not saved for design ' + esc(failed.join(', ')) + ' – add it from Stock.</span>' : '') +
        (data.skipped.length ? '<br>' + data.skipped.length + ' incomplete row(s) were skipped.' : '') + '</p>' +
        '<div class="btn-row"><button class="btn" id="kLbl">Print labels</button><button class="btn light" id="kStock">View stock</button></div>');
      document.getElementById('kLbl').onclick = function () { closeModal(); location.hash = '#/barcodes/bill/' + encodeURIComponent(r.bill_key); };
      document.getElementById('kStock').onclick = function () { closeModal(); location.hash = '#/stock'; };
    });
  }
  /* ---------- SKU Master with Lot / Bill No. column: one Excel for all lots ---------- */
  function lotBill(lot) { return S.purchases.find(function (p) { return String(p.bill_no).trim() === String(lot).trim(); }) || null; }
  function lotDiff(lot, lines) {
    const b = lotBill(lot);
    const old = {}; if (b) b.lines.forEach(function (l) { old[l.code] = (old[l.code] || 0) + l.pieces; });
    const now = {}; lines.forEach(function (l) { now[l.code] = l.pieces; });
    const added = [], changed = [], removed = [], oversold = [];
    Object.keys(now).forEach(function (c) { if (!(c in old)) added.push(c); else if (old[c] !== now[c]) changed.push(c + ' ' + old[c] + '→' + now[c]); });
    Object.keys(old).forEach(function (c) { if (!(c in now)) removed.push(c); });
    Object.keys(now).forEach(function (c) { const st = stockOf(c); if (st && b && st.sold > now[c] + (st.bought - (old[c] || 0))) oversold.push(c + ' (bought ' + now[c] + ', sold ' + st.sold + ')'); });
    return { bill: b, added: added, changed: changed, removed: removed, oversold: oversold, same: !!b && !added.length && !changed.length && !removed.length };
  }
  function previewLots(data) {
    const el = document.getElementById('kPrev');
    const lots = []; const byLot = {};
    data.rows.forEach(function (l) { if (!byLot[l.lot]) { byLot[l.lot] = []; lots.push(l.lot); } byLot[l.lot].push(l); });
    const st8 = { photos: true, replacePhotos: false, lots: {} };
    lots.forEach(function (lot) {
      const lines = byLot[lot], d = lotDiff(lot, lines);
      const L = st8.lots[lot] = { lines: lines, diff: d, include: !d.same, rates: {}, bill: { date: today(), wholesaler: '', gst: '', shipping: '', other: '', paid: '', invoice_pieces: '' } };
      Array.from(new Set(lines.map(function (l) { return l.type; }))).forEach(function (t) {
        const bl = d.bill && d.bill.lines.find(function (x) { return x.type === t; });
        const sk = S.stock.filter(function (x) { return x.type === t; }).pop();
        L.rates[t] = { rate: bl ? bl.rate : '', price: bl && bl.suggested_price ? bl.suggested_price : (sk ? sk.suggested_price || '' : '') };
      });
    });
    const needPhoto = Object.keys(data.photos).filter(function (dz) { const x = designOf(dz); return !(x && x.photo); });
    function draw() {
      const pcs = data.rows.reduce(function (a, l) { return a + l.pieces; }, 0);
      let h = '<div class="pline"><b>' + lots.length + ' lot(s) · ' + data.rows.length + ' SKU rows · ' + pcs + ' pcs bought · ' + Object.keys(data.photos).length + ' photos</b><div class="muted small">Each lot is matched to the purchase bill with the same number. Lots with no change are left alone, so you can import the whole file every time.</div></div>';
      if (data.skipped.length) h += '<div class="pline" style="border-color:#E0B44B;background:#FFF9EA"><b>' + data.skipped.length + ' row(s) skipped</b> – incomplete:<ul class="small" style="margin:6px 0 0;padding-left:18px">' +
        data.skipped.slice(0, 12).map(function (x) { return '<li>Row ' + x.row + (x.label ? ' (' + esc(x.label) + ')' : '') + ': ' + esc(x.why) + '</li>'; }).join('') + (data.skipped.length > 12 ? '<li>…and ' + (data.skipped.length - 12) + ' more</li>' : '') + '</ul></div>';
      if (data.notes.length) h += '<div class="pline"><ul class="small" style="margin:0;padding-left:18px">' + data.notes.slice(0, 8).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
      lots.forEach(function (lot, li) {
        const L = st8.lots[lot], d = L.diff, b = d.bill;
        const lp = L.lines.reduce(function (a, l) { return a + l.pieces; }, 0);
        const badge2 = d.same ? '<span class="badge green">No change</span>' : b ? '<span class="badge amber">Update bill</span>' : '<span class="badge">New bill</span>';
        h += '<div class="pline"><div class="row" style="justify-content:space-between"><b>Lot ' + esc(lot) + '</b>' + badge2 + '</div>' +
          '<div class="muted small">' + L.lines.length + ' SKUs · ' + lp + ' pcs' + (b ? ' · ' + esc(b.wholesaler) + ' · app has ' + b.pieces + ' pcs' : '') + '</div>';
        if (!d.same) {
          const parts = [];
          if (d.added.length) parts.push(d.added.length + ' new SKU(s)');
          if (d.changed.length) parts.push('qty changed: ' + d.changed.slice(0, 6).join(', ') + (d.changed.length > 6 ? '…' : ''));
          if (d.removed.length) parts.push('removed from bill: ' + d.removed.slice(0, 6).join(', ') + (d.removed.length > 6 ? '…' : ''));
          if (b) h += '<div class="small" style="margin-top:4px">' + esc(parts.join(' · ')) + '</div>';
          if (d.oversold.length) h += '<div class="small" style="color:var(--red)">More sold than bought: ' + esc(d.oversold.join(', ')) + '</div>';
          h += '<label class="row small" style="margin-top:6px"><input type="checkbox" data-linc="' + li + '"' + (L.include ? ' checked' : '') + '> Import this lot</label>';
          if (L.include) {
            if (!b) {
              const nb = L.bill;
              h += '<div class="grid2"><label class="f">Wholesaler *<select data-lb="wholesaler" data-li="' + li + '">' + opts(S.wholesalers.filter(function (w) { return w.name !== OPENING; }).map(function (w) { return w.name; }).concat([{ value: OPENING, label: 'Opening stock (no bill)' }]), nb.wholesaler, 'Choose…') + '</select></label>' +
                '<label class="f">Bill date *<input type="date" data-lb="date" data-li="' + li + '" value="' + esc(nb.date) + '"></label></div>' +
                '<div class="grid3"><label class="f">GST (₹)<input type="number" data-lb="gst" data-li="' + li + '" value="' + esc(nb.gst) + '"></label><label class="f">Shipping (₹)<input type="number" data-lb="shipping" data-li="' + li + '" value="' + esc(nb.shipping) + '"></label><label class="f">Other (₹)<input type="number" data-lb="other" data-li="' + li + '" value="' + esc(nb.other) + '"></label></div>' +
                '<div class="grid2"><label class="f">Amount paid (₹)<input type="number" data-lb="paid" data-li="' + li + '" value="' + esc(nb.paid) + '"></label><label class="f">Total pcs on invoice<input type="number" data-lb="invoice_pieces" data-li="' + li + '" value="' + esc(nb.invoice_pieces) + '"></label></div>';
            } else h += '<div class="muted small">GST, shipping and paid amount on the bill stay as they are.</div>';
            h += '<table class="t imp-table"><thead><tr><th>Category</th><th>Rate / pc ₹ *</th><th>Selling price ₹</th></tr></thead><tbody>' +
              Object.keys(L.rates).map(function (t) { const r = L.rates[t]; return '<tr><td>' + esc(t) + '</td><td><input type="number" inputmode="decimal" data-lr="' + esc(t) + '" data-li="' + li + '" data-kf="rate" value="' + esc(r.rate) + '"></td><td><input type="number" inputmode="decimal" data-lr="' + esc(t) + '" data-li="' + li + '" data-kf="price" value="' + esc(r.price) + '"></td></tr>'; }).join('') + '</tbody></table>' +
              (b ? '<p class="muted small" style="margin:2px 0 0">SKUs already on the bill keep their own rate and price.</p>' : '');
          }
        }
        h += '</div>';
      });
      if (Object.keys(data.photos).length) h += '<label class="row small"><input type="checkbox" id="lPh"' + (st8.photos ? ' checked' : '') + '> Save photos for designs that don\'t have one yet (' + needPhoto.length + ')</label>' +
        '<label class="row small"><input type="checkbox" id="lPhR"' + (st8.replacePhotos ? ' checked' : '') + '> Also replace photos already in the app</label>';
      const n = lots.filter(function (l) { return st8.lots[l].include && !st8.lots[l].diff.same; }).length;
      const photoN = st8.photos ? (st8.replacePhotos ? Object.keys(data.photos).length : needPhoto.length) : 0;
      h += (n || photoN) ? '<button class="btn block big" id="lGo" style="margin-top:10px">' + (n ? 'Import ' + n + ' lot(s)' : 'Save photos only') + '</button>' : '<div class="empty">Everything in this file is already in the app ✔</div>';
      el.innerHTML = h;
      document.querySelectorAll('[data-linc]').forEach(function (i) { i.onchange = function () { st8.lots[lots[+i.dataset.linc]].include = i.checked; draw(); }; });
      document.querySelectorAll('[data-lb]').forEach(function (i) { i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', function () { st8.lots[lots[+i.dataset.li]].bill[i.dataset.lb] = i.value; }); });
      document.querySelectorAll('[data-lr]').forEach(function (i) { i.addEventListener('input', function () { st8.lots[lots[+i.dataset.li]].rates[i.dataset.lr][i.dataset.kf] = i.value; }); });
      const p1 = document.getElementById('lPh'); if (p1) p1.onchange = function () { st8.photos = p1.checked; draw(); };
      const p2 = document.getElementById('lPhR'); if (p2) p2.onchange = function () { st8.replacePhotos = p2.checked; draw(); };
      const go = document.getElementById('lGo'); if (go) go.onclick = function () { importLots(this, data, lots, st8, needPhoto); };
    }
    draw();
  }
  function importLots(btn, data, lots, st8, needPhoto) {
    const todo = lots.filter(function (l) { return st8.lots[l].include && !st8.lots[l].diff.same; });
    const jobs = [];
    for (let i = 0; i < todo.length; i++) {
      const lot = todo[i], L = st8.lots[lot], b = L.diff.bill;
      const oldBy = {}; if (b) b.lines.forEach(function (l) { oldBy[l.code] = l; });
      const lines = [];
      for (let j = 0; j < L.lines.length; j++) {
        const l = L.lines[j], o = oldBy[l.code], r = L.rates[l.type];
        const rate = o ? o.rate : num(r.rate);
        if (!rate) return toast('Lot ' + lot + ': enter the rate per piece for ' + l.type, true);
        lines.push({ type: l.type, design: l.design, colour: l.colour, size: l.size, pieces: l.pieces, rate: rate,
          suggested_price: o ? o.suggested_price : num(r.price), finish: o && o.finish_set ? o.finish : '', description: o ? o.description || '' : '' });
      }
      let bill;
      if (b) bill = { bill_no: b.bill_no, date: b.date, wholesaler: b.wholesaler, gst: b.gst, shipping: b.shipping, other: b.other, paid: b.paid, invoice_pieces: b.invoice_pieces === null ? '' : b.invoice_pieces, notes: b.notes };
      else {
        bill = Object.assign({ bill_no: lot, notes: 'SKU Master import' }, L.bill);
        if (!bill.wholesaler || !bill.date) return toast('Lot ' + lot + ': choose the wholesaler and date', true);
        if (bill.wholesaler === OPENING) { bill.gst = 0; bill.shipping = 0; bill.other = 0; bill.invoice_pieces = ''; bill.paid = lines.reduce(function (a, l) { return a + l.pieces * l.rate; }, 0); }
      }
      jobs.push({ lot: lot, bill: bill, lines: lines, replace: !!b });
    }
    const photoDesigns = st8.photos ? (st8.replacePhotos ? Object.keys(data.photos) : needPhoto) : [];
    busyBtn(btn, 'Saving…', async function () {
      const done = [];
      for (let i = 0; i < jobs.length; i++) {
        btn.innerHTML = 'Saving lot ' + jobs[i].lot + '…';
        const r = await api('savePurchase', { bill: jobs[i].bill, lines: jobs[i].lines, replace: jobs[i].replace }, 'write');
        done.push({ lot: jobs[i].lot, key: r.bill_key, pcs: jobs[i].lines.reduce(function (a, l) { return a + l.pieces; }, 0), n: jobs[i].lines.length });
      }
      let ok = 0; const failed = [];
      for (let i = 0; i < photoDesigns.length; i++) {
        const dz = photoDesigns[i], p = data.photos[dz];
        btn.innerHTML = 'Saving photo ' + (i + 1) + ' of ' + photoDesigns.length + '…';
        try {
          const enc = await encodeFile(new File([p.bytes], p.name, { type: /\.png$/i.test(p.name) ? 'image/png' : 'image/jpeg' }), 900);
          const row = data.rows.find(function (l) { return l.design === dz; });
          await api('uploadDesignPhoto', Object.assign({ design_no: dz, type: row ? row.type : '' }, enc), 'write'); ok++;
        } catch (e) { failed.push(dz); }
      }
      await afterWrite();
      modal('<h3>Import done ✔</h3><p>' + (done.length ? done.map(function (d) { return 'Lot <b>' + esc(d.lot) + '</b>: ' + d.n + ' SKUs · ' + d.pcs + ' pcs'; }).join('<br>') : 'No lot changes') +
        (photoDesigns.length ? '<br>Photos saved: ' + ok + ' of ' + photoDesigns.length : '') + (failed.length ? '<br><span style="color:var(--red)">Photo not saved for design ' + esc(failed.join(', ')) + '</span>' : '') + '</p>' +
        '<div class="btn-row">' + (done.length ? '<button class="btn" id="kLbl">Print labels</button>' : '') + '<button class="btn light" id="kStock">View stock</button></div>');
      const kl = document.getElementById('kLbl'); if (kl) kl.onclick = function () { closeModal(); location.hash = '#/barcodes/bill/' + encodeURIComponent(done[done.length - 1].key); };
      document.getElementById('kStock').onclick = function () { closeModal(); location.hash = '#/stock'; };
    });
  }

  function xdate(v) {
    if (v instanceof Date) { const d = new Date(v.getTime() + 12 * 3600000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 86400000)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    const m = String(v || '').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + pad(+m[2]) + '-' + pad(+m[1]); }
    return v ? String(v).trim() : '';
  }
  function parseTracker(wb, skipDummy) {
    const rows = function (name, start) { const ws = wb.Sheets[name]; if (!ws) return []; return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).slice(start); };
    const isDummy = function (r) { return skipDummy && r.some(function (c) { return /DUMMY|SAMPLE|EXAMPLE/i.test(String(c)); }); };
    const wholesalers = rows('Wholesalers', 1).filter(function (r) { return r[0] && !isDummy(r); }).map(function (r) {
      return { name: String(r[0]).trim(), contact: r[1], phone: r[2], email: r[3], address: r[4], city: r[5], gstin: r[6], terms: r[7], returns: r[8], sells: r[9] };
    });
    const pmap = {}, porder = [];
    rows('Purchases', 1).forEach(function (r) {
      if (!r[0] || !r[3] || !r[4] || isDummy(r)) return;
      const k = String(r[0]).trim() + '|' + String(r[2]).trim();
      if (!pmap[k]) { pmap[k] = { bill: { bill_no: String(r[0]).trim(), date: xdate(r[1]), wholesaler: String(r[2]).trim(), gst: 0, shipping: 0, other: 0, paid: 0, invoice_pieces: '' }, lines: [] }; porder.push(k); }
      const p = pmap[k];
      p.bill.gst += num(r[8]); p.bill.shipping += num(r[9]); p.bill.other += num(r[10]); p.bill.paid += num(r[11]);
      if (r[12] !== '') p.bill.invoice_pieces = num(r[12]);
      p.lines.push({ type: String(r[3]).trim(), size: String(r[4]).trim().toUpperCase(), pieces: num(r[5]), rate: num(r[6]), suggested_price: num(r[7]), description: r[13] });
    });
    const smap = {}, sorder = [];
    rows('Sales', 2).forEach(function (r) {
      if (!r[1] || !r[3] || isDummy(r)) return;
      const no = String(r[1]).trim();
      if (!smap[no]) { smap[no] = { bill: { bill_no: no, date: xdate(r[0]) }, customer: {}, items: [] }; sorder.push(no); }
      const s = smap[no];
      if (r[4]) s.bill.order_type = r[4];
      if (r[5]) s.bill.channel = r[5];
      if (r[6]) { const m = String(r[6]).split('–'); s.customer.phone = m[m.length - 1]; s.customer.name = s.customer.name || m.slice(0, -1).join('–').trim(); }
      if (r[7]) s.customer.name = r[7];
      if (r[8]) s.customer.phone = r[8];
      if (r[9]) s.customer.address = r[9];
      if (r[10]) s.customer.city = r[10];
      if (r[11]) s.customer.state = r[11];
      if (r[12]) s.customer.pin = r[12];
      if (r[13] !== '') s.bill.delivery = num(r[13]);
      if (r[14]) s.bill.payment = r[14];
      if (r[15]) s.bill.courier = r[15];
      if (r[16]) s.bill.tracking = r[16];
      s.items.push({ code: String(r[3]).trim().toUpperCase(), price: num(r[2]), returned: r[17] === 'Yes' ? 'Yes' : '', note: r[18] });
    });
    return { wholesalers: wholesalers, purchases: porder.map(function (k) { return pmap[k]; }), sales: sorder.map(function (k) { return smap[k]; }) };
  }

  /* ---------------- start ---------------- */
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });
  render();
})();
