/* Gourmand House stamp card.
   One stamp per paid order (matched to the email used at Square checkout). 6 stamps = a free cookie of your choice,
   added at $0 to your next website order. The card key is saved on this device; on another device, customers can
   find their card with their checkout email + the receipt number from their Square receipt. */
(function () {
  'use strict';
  var KEY = 'gh-card';
  var SEAL = 'assets/stamp-gh-ink.png';
  var API = ((window.DROP || {}).inventoryEndpoint || '').replace(/\/stock$/, '/loyalty');
  var ROT = [-9, 6, -4, 10, -7, 4];
  var state = null;
  var listeners = [];
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function token() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function saveToken(t) { try { if (t) localStorage.setItem(KEY, t); } catch (e) {} }
  function setState(s) { state = s; listeners.forEach(function (f) { try { f(s); } catch (e) {} }); }
  function api(path, opts) {
    if (!/^https:\/\//.test(API)) return Promise.reject(new Error('offline'));
    return fetch(API + path, Object.assign({ cache: 'no-store' }, opts || {})).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.__status = r.status; return d; });
    });
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function message(s) {
    if (!s) return '';
    if (s.rewardsReady > 1) return 'You have ' + s.rewardsReady + ' free cookies waiting! One gets added to each order. Pick your flavour in your cart.';
    if (s.rewardsReady === 1) return 'Your card is full! Your next order comes with a free cookie of your choice. Pick your flavour in your cart.';
    if (s.rewardOnHold) return 'Your free cookie is saved to an order you started. Finish that checkout to claim it.';
    var left = s.perReward - s.stamps;
    return s.stamps + ' of ' + s.perReward + ' stamps · ' + plural(left, 'more order', 'more orders') + ' until a free cookie of your choice.';
  }

  // Draws the card into box. opts.fresh = true animates the newest stamp landing.
  function render(box, s, opts) {
    opts = opts || {};
    box.textContent = '';
    var card = el('div', 'sc' + (opts.sample ? ' sc-sample' : ''));
    var head = el('div', 'sc-head');
    var logo = el('img'); logo.src = 'assets/logo-seal-200.png'; logo.alt = ''; logo.width = 40; logo.height = 40;
    var ht = el('div'); ht.appendChild(el('b', null, 'The Gourmand Stamp Card'));
    ht.appendChild(el('small', null, opts.sample ? 'Every order earns a stamp' : (s && s.email ? s.email : '')));
    head.appendChild(logo); head.appendChild(ht); card.appendChild(head);
    var grid = el('ol', 'sc-grid');
    var filled = s ? s.stamps : 0, per = s ? s.perReward : 6;
    for (var i = 0; i < per; i++) {
      var li = el('li', 'sc-slot' + (i < filled ? ' on' : '') + (i === per - 1 ? ' last' : ''));
      li.setAttribute('aria-label', 'Stamp ' + (i + 1) + (i < filled ? ', stamped' : ', empty'));
      li.appendChild(el('span', 'sc-num', i === per - 1 ? 'Free' : String(i + 1)));
      if (i < filled) {
        var ink = el('img', 'sc-ink'); ink.src = SEAL; ink.alt = ''; ink.style.setProperty('--r', ROT[i % ROT.length] + 'deg');
        li.appendChild(ink);
        if (opts.fresh && i === filled - 1 && !reduce) li.classList.add('new');
      }
      grid.appendChild(li);
    }
    card.appendChild(grid);
    var ready = s && s.rewardsReady > 0;
    if (ready) card.classList.add('full');
    card.appendChild(el('p', 'sc-msg', opts.sample ? 'Collect 6 stamps and the next order comes with a free cookie of your choice.' : message(s)));
    box.appendChild(card);
    if (opts.fresh && !reduce) setTimeout(function () { card.classList.add('thump'); }, 700);
    return card;
  }

  function refresh() {
    var t = token();
    if (!t) { setState(null); return Promise.resolve(null); }
    return api('/card?t=' + encodeURIComponent(t)).then(function (d) {
      if (d.__status === 200) { setState(d); return d; }
      if (d.__status === 404) { try { localStorage.removeItem(KEY); } catch (e) {} setState(null); }
      return null;
    }).catch(function () { return null; });
  }

  // After paying: stamp the order (retries while Square finishes the payment).
  function claim(orderId, tries) {
    tries = tries || 0;
    return api('/order?id=' + encodeURIComponent(orderId)).then(function (d) {
      if (d.__status === 202 && tries < 6) return new Promise(function (res) { setTimeout(res, 2000); }).then(function () { return claim(orderId, tries + 1); });
      if (d.__status !== 200) return null;
      saveToken(d.token); setState(d); return d;
    }).catch(function () { return null; });
  }

  /* ---------- "My stamp card" pop-up ---------- */
  function openModal() {
    var m = $('stampModal'); if (!m) return;
    var body = $('stampBody'); body.textContent = '';
    $('stampModalTitle').textContent = state ? 'Your stamp card' : 'The Gourmand stamp card';
    if (state) {
      render(body, state);
      var how = el('p', 'sc-note', 'One stamp per order, matched to the email you use at checkout. Your free cookie is added to your next order at no charge.');
      body.appendChild(how);
    } else {
      body.appendChild(el('p', 'thanks-sub', 'Every order earns a stamp. Collect 6 and your next order comes with a free cookie of your choice.'));
      var sample = el('div'); render(sample, { stamps: 0, perReward: 6 }, { sample: true }); body.appendChild(sample);
      var f = el('form', 'sc-find'); f.noValidate = true;
      f.appendChild(el('h3', null, 'Already ordered? Find your card'));
      var e1 = el('input'); e1.type = 'email'; e1.placeholder = 'Email you used at checkout'; e1.autocomplete = 'email'; e1.required = true; e1.setAttribute('aria-label', 'Email you used at checkout');
      var e2 = el('input'); e2.type = 'text'; e2.placeholder = 'Receipt number, e.g. #A1B2'; e2.maxLength = 9; e2.setAttribute('aria-label', 'Receipt number from your Square receipt'); e2.autocapitalize = 'characters';
      var hint = el('small', null, 'Your receipt number is in the Square receipt email we sent when you paid.');
      var err = el('p', 'sc-err'); err.setAttribute('role', 'alert');
      var go = el('button', 'btn', 'Find my card'); go.type = 'submit';
      f.appendChild(e1); f.appendChild(e2); f.appendChild(hint); f.appendChild(err); f.appendChild(go);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault(); err.textContent = '';
        if (!/^\S+@\S+\.\S+$/.test(e1.value.trim()) || !e2.value.trim()) { err.textContent = 'Please enter your email and receipt number.'; return; }
        go.disabled = true; go.textContent = 'Looking…';
        api('/find', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e1.value.trim(), receipt: e2.value.trim() }) })
          .then(function (d) {
            if (d.__status === 200 && d.token) { saveToken(d.token); setState(d); openModal(); return; }
            err.textContent = d.error || 'Something went wrong. Please try again.';
          })
          .catch(function () { err.textContent = 'Couldn’t reach the stamp card service. Please try again.'; })
          .then(function () { go.disabled = false; go.textContent = 'Find my card'; });
      });
      body.appendChild(f);
    }
    m.hidden = false; document.body.classList.add('locked');
    $('stampDone').focus({ preventScroll: true });
  }
  function closeModal() { var m = $('stampModal'); if (m && !m.hidden) { m.hidden = true; document.body.classList.remove('locked'); } }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-stamp-card]');
    if (t) { e.preventDefault(); openModal(); }
  });
  document.addEventListener('DOMContentLoaded', function () {
    var m = $('stampModal'); if (!m) return;
    $('stampDone').addEventListener('click', closeModal);
    m.addEventListener('click', function (e) { if (e.target === m) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    var demo = $('stampDemo'); if (demo) render(demo, { stamps: 3, perReward: 6 }, { sample: true });
    if (/[?&]stampcard=1/.test(location.search)) openModal();
  });

  window.GHStamp = {
    token: token, claim: claim, refresh: refresh, render: render, open: openModal,
    get state() { return state; },
    onChange: function (f) { listeners.push(f); }
  };
  refresh();
})();
