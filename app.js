/* Shared helpers for the account pages (accedi, account, admin).
   Everything that comes from the server is put on the page with textContent (via h()), never innerHTML. */
(function () {
  'use strict';

  async function api(url, opts) {
    opts = opts || {};
    const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'X-Requested-With': 'aerial' } };
    if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    let r;
    try { r = await fetch(url, init); } catch (e) { throw Object.assign(new Error('Connessione assente. Riprova.'), { status: 0 }); }
    const d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw Object.assign(new Error(d.error || 'Qualcosa è andato storto. Riprova.'), { status: r.status });
    return d;
  }

  const PROPS = { value: 1, selected: 1, checked: 1, disabled: 1 };
  function h(tag, attrs) {
    const el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      const v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (PROPS[k]) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) return c.forEach(add);
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    });
    return el;
  }

  const money = function (c) { return (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }); };
  const when = function (iso) {
    return iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  };

  let toastEl, toastTimer;
  function toast(msg, isErr) {
    if (!toastEl) { toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.toggle('err', !!isErr);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, isErr ? 6000 : 3200);
  }

  // Words the customer sees, and the words the admin sees, for each order status.
  const STATUS_CUSTOMER = {
    pending: 'In attesa di pagamento', authorized: 'In attesa di un booster', assigned: 'Booster assegnato',
    capturing: 'Pagamento in corso', active: 'In corso', completed: 'Completato', canceled: 'Annullato',
  };
  const STATUS_ADMIN = {
    pending: 'Non pagato', authorized: 'Da assegnare', assigned: 'Assegnato, da incassare',
    capturing: 'Incasso in corso', active: 'Incassato · in corso', completed: 'Completato', canceled: 'Annullato',
  };
  const ROLE_LABEL = { customer: 'Cliente', booster: 'Booster', admin: 'Admin' };

  function badge(status, labels) { return h('span', { class: 'badge st-' + status }, (labels || STATUS_CUSTOMER)[status] || status); }

  // Fills <header class="top" data-top="current-page"> with the brand and links.
  async function top(current) {
    const el = document.querySelector('header.top');
    if (!el) return;
    el.innerHTML = '<a class="brand" href="/" aria-label="Aerial, home"><svg viewBox="0 0 48 48" aria-hidden="true"><defs><mask id="mc" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff"/><path d="M-2 40C10 30 22 20 38 12" stroke="#000" stroke-width="4.6" fill="none" stroke-linecap="round"/></mask></defs><path mask="url(#mc)" fill="currentColor" d="M22 4 42 46H29.4L22 33 14.6 46H2z"/><circle cx="41" cy="9.5" r="5" fill="#FF6A1A"/></svg><span aria-hidden="true">aer<b>ı</b>al</span></a><nav id="topnav" aria-label="Account"></nav>';
  }

  function nav(user, current) {
    const n = document.getElementById('topnav');
    if (!n) return;
    n.replaceChildren();
    n.append(h('a', { href: '/' }, 'Sito'));
    if (user) {
      n.append(h('a', Object.assign({ href: '/account' }, current === 'account' ? { 'aria-current': 'page' } : {}), 'Il mio account'));
      if (user.role === 'admin') n.append(h('a', Object.assign({ href: '/admin' }, current === 'admin' ? { 'aria-current': 'page' } : {}), 'Admin'));
      n.append(h('button', { type: 'button', onclick: logout }, 'Esci'));
    } else {
      n.append(h('a', { href: '/accedi' }, 'Accedi'));
    }
  }

  async function logout() {
    try { await api('/api/auth', { method: 'POST', body: { action: 'logout' } }); } catch (e) { /* cookies are cleared either way */ }
    location.href = '/';
  }

  // Resolves to the signed-in user, or sends the visitor to the login page.
  async function requireLogin() {
    let d;
    try { d = await api('/api/auth'); } catch (e) { d = { user: null }; }
    if (!d.user) {
      location.replace('/accedi?next=' + encodeURIComponent(location.pathname));
      return new Promise(function () {});
    }
    return d.user;
  }

  window.Aerial = { api: api, h: h, money: money, when: when, toast: toast, badge: badge, top: top, nav: nav, logout: logout, requireLogin: requireLogin,
    STATUS_CUSTOMER: STATUS_CUSTOMER, STATUS_ADMIN: STATUS_ADMIN, ROLE_LABEL: ROLE_LABEL };
})();
