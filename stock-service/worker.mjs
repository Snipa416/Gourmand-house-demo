const CAPACITY = 200;
const ITEMS = new Map([
  ['milk/dark chocolate sea salt', 1], ['chocolate sea salt', 1],
  ['maple fudge & pecan', 1], ['butter fudge', 1],
  ['choose your three', 3], ['three-cookie pack', 3], ['choose your six', 6],
  ['the mixed six', 6], ['mixed six', 6],
  ['free cookie (stamp card reward)', 1]
]);
let cached;

export function summarize(orders, payments, { location, start, end, now }) {
  const paid = new Map();
  for (const payment of payments) {
    if (payment.status !== 'COMPLETED' || payment.location_id !== location || !payment.order_id) continue;
    const money = payment.amount_money;
    if (money?.currency !== 'CAD' || !Number.isSafeInteger(money.amount) || money.amount < 0) throw new Error('Invalid payment');
    paid.set(payment.order_id, (paid.get(payment.order_id) ?? 0) + money.amount);
  }
  let sold = 0;
  const seen = new Set();
  for (const order of orders) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    const created = Date.parse(order.created_at);
    if (order.location_id !== location || order.state === 'CANCELED' ||
        !Number.isFinite(created) || created < Date.parse(start) || created >= Date.parse(end)) continue;
    const total = order.net_amounts?.total_money ?? order.total_money;
    if (!paid.has(order.id)) continue;
    if (total?.currency !== 'CAD' || !Number.isSafeInteger(total.amount) || total.amount < 0) throw new Error('Invalid order');
    if (paid.get(order.id) < total.amount) continue;
    if (!Array.isArray(order.line_items) || !order.line_items.length) throw new Error('Missing order items');
    for (const item of order.line_items) {
      const units = ITEMS.get(String(item.name).trim().toLowerCase());
      const quantity = Number(item.quantity);
      // Unknown products must be reviewed rather than silently overstating remaining stock.
      if (!units || !Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Unrecognized cookie item');
      sold += units * quantity;
    }
  }
  if (!Number.isSafeInteger(sold)) throw new Error('Invalid count');
  return { capacity: CAPACITY, remaining: Math.max(0, CAPACITY - sold), confirmedCookies: sold, updatedAt: now };
}

async function square(path, env, body) {
  const response = await fetch('https://connect.squareup.com/v2/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + env.SQUARE_ACCESS_TOKEN, 'Square-Version': '2026-09-16', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Square unavailable');
  const result = await response.json();
  if (result.errors?.length) throw new Error('Square error');
  return result;
}

async function readStock(env) {
  const now = new Date().toISOString();
  const end = new Date(Math.max(Date.parse(env.DROP_START), Math.min(Date.now(), Date.parse(env.DROP_END)))).toISOString();
  const orders = [], payments = [];
  let cursor;
  for (let page = 0; page < 10; page++) {
    const result = await square('orders/search', env, {
      location_ids: [env.SQUARE_LOCATION_ID], limit: 1000, return_entries: false,
      query: { filter: { date_time_filter: { created_at: { start_at: env.DROP_START, end_at: end } } } },
      ...(cursor ? { cursor } : {})
    });
    orders.push(...(result.orders ?? []));
    cursor = result.cursor;
    if (!cursor) break;
    if (page === 9) throw new Error('Too many orders');
  }
  cursor = undefined;
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({ location_id: env.SQUARE_LOCATION_ID, begin_time: env.DROP_START, end_time: end, limit: '100' });
    if (cursor) params.set('cursor', cursor);
    const result = await square('payments?' + params, env);
    payments.push(...(result.payments ?? []));
    cursor = result.cursor;
    if (!cursor) break;
    if (page === 9) throw new Error('Too many payments');
  }
  return summarize(orders, payments, { location: env.SQUARE_LOCATION_ID, start: env.DROP_START, end: env.DROP_END, now });
}

const PRODUCTS = {
  chocolate: { name: 'Milk/Dark Chocolate Sea Salt', cents: 600, cookies: 1 },
  maple: { name: 'Maple Fudge & Pecan', cents: 600, cookies: 1 },
  butter: { name: 'Butter Fudge', cents: 600, cookies: 1 },
  three: { name: 'Choose your three', cents: 1700, cookies: 3, flavours: 3 },
  sixpick: { name: 'Choose your six', cents: 3200, cookies: 6, flavours: 6 },
  box: { name: 'The Mixed Six', cents: 3200, cookies: 6 }
};
const FLAVOURS = { chocolate: 'Milk/Dark Chocolate Sea Salt', maple: 'Maple Fudge & Pecan', butter: 'Butter Fudge' };
const MAX_COOKIES_PER_ORDER = 24;   // change here to raise or lower the per-order limit
const HST_PERCENT = '13';           // change here if the tax rate changes
const PICKUP_DAY = 'Saturday, December 12, 2026';
const PICKUP_HOURS = '3-8 p.m.';
const PICKUP_AT = '2026-12-12T15:00:00-05:00';
const PICKUP_PLACE_PUBLIC = 'Gourmand House Pickup, Scarborough, ON';
function pickupLine(env, hours) { return 'Pickup ' + PICKUP_DAY + ', ' + hours + ' at ' + (env.PICKUP_ADDRESS ? 'Gourmand House Pickup, ' + env.PICKUP_ADDRESS : PICKUP_PLACE_PUBLIC) + '.'; }
// Shown on the Square receipt and order. Keep in sync with the pickup policy on the website.
const PICKUP_POLICY = ' Pickup is only at this location during the selected time. Please notify us in advance of any delay: orders not collected on time without notice are cancelled and are not eligible for a refund.';
// Hourly pickup slots: key is the start hour (24h), value is [label, start time].
const SLOTS = {
  '15': ['3:00-4:00 p.m.', '2026-12-12T15:00:00-05:00'],
  '16': ['4:00-5:00 p.m.', '2026-12-12T16:00:00-05:00'],
  '17': ['5:00-6:00 p.m.', '2026-12-12T17:00:00-05:00'],
  '18': ['6:00-7:00 p.m.', '2026-12-12T18:00:00-05:00'],
  '19': ['7:00-8:00 p.m.', '2026-12-12T19:00:00-05:00']
};
const RETURN_URL = 'https://gourmandhouse.ca/?ordered=1';

export function buildCart(input) {
  if (!input || !Array.isArray(input.items) || !input.items.length || input.items.length > 20) throw new Error('Your cart is empty.');
  const lines = [];
  let cookies = 0;
  for (const raw of input.items) {
    const product = Object.hasOwn(PRODUCTS, raw?.id) ? PRODUCTS[raw.id] : null;
    const quantity = raw?.qty;
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_COOKIES_PER_ORDER) throw new Error('One of the items in your cart is not valid.');
    let note;
    if (product.flavours) {
      const picks = raw.flavours;
      if (!Array.isArray(picks) || picks.length !== product.flavours || !picks.every(f => Object.hasOwn(FLAVOURS, f))) {
        throw new Error('Please choose a flavour for every cookie in your pack.');
      }
      note = picks.map(f => FLAVOURS[f]).join(' + ');
    }
    cookies += product.cookies * quantity;
    lines.push({
      name: product.name, quantity: String(quantity),
      base_price_money: { amount: product.cents, currency: 'CAD' },
      ...(note ? { note } : {})
    });
  }
  if (cookies > MAX_COOKIES_PER_ORDER) throw new Error('Orders are limited to ' + MAX_COOKIES_PER_ORDER + ' cookies. Please remove a few items.');
  let slot = null;
  if (input.pickupSlot !== undefined) {
    if (typeof input.pickupSlot !== 'string' || !Object.hasOwn(SLOTS, input.pickupSlot)) throw new Error('Please choose a pickup time.');
    slot = input.pickupSlot;
  }
  let reward = null;
  if (input.reward !== undefined && input.reward !== null) {
    if (!Object.hasOwn(FLAVOURS, input.reward)) throw new Error('Please choose a flavour for your free cookie.');
    reward = input.reward;
  }
  if (input.card !== undefined && input.card !== null && (typeof input.card !== 'string' || input.card.length > 64)) throw new Error('Your stamp card could not be read. Please refresh the page.');
  return { lines, cookies, slot, reward, card: input.card || null };
}

function paymentLinkBody(env, lines, withPickup, slot, buyerEmail) {
  const when = slot ? SLOTS[slot] : null;
  const pickupAt = when ? when[1] : PICKUP_AT;
  const pickupText = pickupLine(env, when ? when[0] : PICKUP_HOURS) + PICKUP_POLICY;
  const order = {
    location_id: env.SQUARE_LOCATION_ID,
    line_items: lines
    // No tax line: Gourmand House is not registered for GST/HST. To charge it later, add
    // taxes: [{ uid: 'hst', name: 'HST', percentage: HST_PERCENT, scope: 'ORDER' }]
  };
  if (withPickup) {
    order.fulfillments = [{
      type: 'PICKUP', state: 'PROPOSED',
      pickup_details: { recipient: { display_name: 'Website order' }, schedule_type: 'SCHEDULED', pickup_at: pickupAt, note: pickupText }
    }];
  }
  return {
    idempotency_key: crypto.randomUUID(),
    order,
    checkout_options: { redirect_url: RETURN_URL, ask_for_shipping_address: false, allow_tipping: false, enable_coupon: false },
    payment_note: pickupText,
    // Prefill the stamp card's email so the stamp lands on the same card.
    ...(buyerEmail ? { pre_populated_data: { buyer_email: buyerEmail } } : {})
  };
}

async function createCheckout(env, input) {
  const { lines, cookies, slot, reward, card } = buildCart(input);
  let DB = null, email = null;
  if (card || reward) {
    try { DB = await loyaltyDb(env); email = await emailForToken(DB, card); } catch { email = null; }
  }
  if (reward) {
    const fail = msg => { const err = new Error(msg); err.status = 400; return err; };
    if (!DB || !email) throw fail('We couldn’t find your stamp card. Remove the free cookie and try again.');
    if ((await cardState(DB, email)).rewardsReady < 1) throw fail('Your free cookie isn’t ready yet. Remove it from your cart to continue.');
    lines.push({ name: REWARD_NAME, quantity: '1', base_price_money: { amount: 0, currency: 'CAD' }, note: FLAVOURS[reward] });
  }
  const needed = cookies + (reward ? 1 : 0);
  const stock = await readStock(env);
  if (needed > stock.remaining) {
    const err = new Error(stock.remaining === 0 ? 'Sorry, this drop is sold out.' : 'Only ' + stock.remaining + ' cookies are left. Please reduce your cart.');
    err.status = 409; throw err;
  }
  let result;
  try { result = await square('online-checkout/payment-links', env, paymentLinkBody(env, lines, true, slot, email)); }
  catch { result = await square('online-checkout/payment-links', env, paymentLinkBody(env, lines, false, slot, email)); }
  const url = result.payment_link?.url, orderId = result.payment_link?.order_id || null;
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('No checkout link');
  if (reward && orderId) {
    await DB.prepare("INSERT OR IGNORE INTO rewards (order_id, email, flavour, status, created_at) VALUES (?, ?, ?, 'pending', ?)")
      .bind(orderId, email, reward, new Date().toISOString()).run();
  }
  return { url, orderId };
}

/* ---------- Stamp card (loyalty) ----------
   One stamp per paid order, matched to the email the customer used at Square checkout.
   Every 6 stamps earns one free cookie of their choice, added at $0 to their next website order.
   Data lives in the Cloudflare D1 database bound to this Worker as DB. Never return full emails. */
const STAMPS_PER_REWARD = 6;
const LOYALTY_FROM = '2026-01-01T00:00:00Z';      // the first scan stamps every paid order since this date
const REWARD_NAME = 'Free cookie (stamp card reward)';
const REWARD_HOLD_MS = 3 * 3600 * 1000;            // an unpaid reward checkout releases the reward after 3 hours
const SCAN_EVERY_MS = 10 * 60 * 1000;
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS stamps (order_id TEXT PRIMARY KEY, email TEXT NOT NULL, receipt TEXT, paid_at TEXT, cents INTEGER)',
  'CREATE INDEX IF NOT EXISTS stamps_email ON stamps (email)',
  'CREATE TABLE IF NOT EXISTS cards (email TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, created_at TEXT)',
  'CREATE TABLE IF NOT EXISTS rewards (order_id TEXT PRIMARY KEY, email TEXT NOT NULL, flavour TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'
];
let schemaReady = false;
async function loyaltyDb(env) {
  if (!env.DB) throw new Error('Stamp card database is not connected');
  if (!schemaReady) { await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))); schemaReady = true; }
  return env.DB;
}
export function cleanEmail(value) {
  const s = String(value || '').trim().toLowerCase();
  return s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}
export function maskEmail(email) { const [u, d] = email.split('@'); return u.slice(0, 2) + '•••@' + d; }
export function stampFromPayment(p, location) {
  if (!p || p.status !== 'COMPLETED' || p.location_id !== location || !p.order_id) return null;
  const paid = p.amount_money?.amount ?? 0, refunded = p.refunded_money?.amount ?? 0;
  if (!(paid > 0) || refunded >= paid) return null;
  const email = cleanEmail(p.buyer_email_address);
  if (!email) return null;
  return { order: p.order_id, email, receipt: String(p.receipt_number || '').toUpperCase(), paidAt: p.created_at || null, cents: paid };
}
export function cardFromCounts(total, rewards, now) {
  let used = 0, held = 0;
  for (const r of rewards) {
    if (r.status === 'used') used++;
    else if (r.status === 'pending' && now - Date.parse(r.created_at) < REWARD_HOLD_MS) held++;
  }
  const ready = Math.max(0, Math.floor(total / STAMPS_PER_REWARD) - used - held);
  return { stamps: ready > 0 ? STAMPS_PER_REWARD : total % STAMPS_PER_REWARD, perReward: STAMPS_PER_REWARD, orders: total, rewardsReady: ready, rewardsUsed: used, rewardOnHold: held > 0 };
}
async function addStamp(DB, s) {
  const r = await DB.prepare('INSERT OR IGNORE INTO stamps (order_id, email, receipt, paid_at, cents) VALUES (?, ?, ?, ?, ?)')
    .bind(s.order, s.email, s.receipt, s.paidAt, s.cents).run();
  await DB.prepare("UPDATE rewards SET status = 'used' WHERE order_id = ? AND status = 'pending'").bind(s.order).run();
  return (r.meta?.changes ?? 0) > 0;
}
async function cardState(DB, email) {
  const total = await DB.prepare('SELECT COUNT(*) AS n FROM stamps WHERE email = ?').bind(email).first('n');
  const rewards = await DB.prepare('SELECT status, created_at FROM rewards WHERE email = ?').bind(email).all();
  return { ...cardFromCounts(Number(total) || 0, rewards.results || [], Date.now()), email: maskEmail(email) };
}
async function tokenFor(DB, email) {
  const found = await DB.prepare('SELECT token FROM cards WHERE email = ?').bind(email).first('token');
  if (found) return found;
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
  await DB.prepare('INSERT OR IGNORE INTO cards (email, token, created_at) VALUES (?, ?, ?)').bind(email, token, new Date().toISOString()).run();
  return DB.prepare('SELECT token FROM cards WHERE email = ?').bind(email).first('token');
}
async function emailForToken(DB, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  return DB.prepare('SELECT email FROM cards WHERE token = ?').bind(token).first('email');
}
// Reads Square payments and stamps every paid order. The first run goes back to LOYALTY_FROM (past orders count).
async function scanPayments(env) {
  const DB = await loyaltyDb(env);
  const last = await DB.prepare("SELECT v FROM meta WHERE k = 'lastScan'").first('v');
  const begin = last ? new Date(Date.parse(last) - 6 * 3600 * 1000).toISOString() : LOYALTY_FROM;
  const end = new Date().toISOString();
  let cursor, added = 0;
  for (let page = 0; page < 50; page++) {
    const params = new URLSearchParams({ location_id: env.SQUARE_LOCATION_ID, begin_time: begin, end_time: end, sort_order: 'ASC', limit: '100' });
    if (cursor) params.set('cursor', cursor);
    const result = await square('payments?' + params, env);
    for (const p of result.payments ?? []) {
      const s = stampFromPayment(p, env.SQUARE_LOCATION_ID);
      if (s && await addStamp(DB, s)) added++;
    }
    cursor = result.cursor;
    if (!cursor) break;
  }
  await DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('lastScan', ?)").bind(end).run();
  return added;
}
async function scanIfStale(env, ctx) {
  try {
    const DB = await loyaltyDb(env);
    const last = await DB.prepare("SELECT v FROM meta WHERE k = 'lastScan'").first('v');
    if (!last) { await scanPayments(env); return; }   // first visit after launch: count past orders before answering
    if (Date.now() - Date.parse(last) > SCAN_EVERY_MS) ctx.waitUntil(scanPayments(env).catch(() => {}));
  } catch {}
}
async function stampOrder(env, orderId) {
  const DB = await loyaltyDb(env);
  const { order } = await square('orders/' + encodeURIComponent(orderId), env);
  if (!order || order.location_id !== env.SQUARE_LOCATION_ID) return null;
  for (const t of order.tenders ?? []) {
    if (!t.payment_id) continue;
    const { payment } = await square('payments/' + encodeURIComponent(t.payment_id), env);
    const s = stampFromPayment(payment, env.SQUARE_LOCATION_ID);
    if (!s) continue;
    const isNew = await addStamp(DB, s);
    return { email: s.email, isNew };
  }
  return { pending: true };
}
async function handleLoyalty(path, request, env, ctx, headers) {
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers });
  const url = new URL(request.url);
  const DB = await loyaltyDb(env);
  if (path === '/loyalty/order' && request.method === 'GET') {
    const id = url.searchParams.get('id') || '';
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(id)) return json({ error: 'Bad order' }, 400);
    await scanIfStale(env, ctx);
    let found;
    try { found = await stampOrder(env, id); } catch { found = null; }
    if (!found) return json({ error: 'Order not found' }, 404);
    if (found.pending) return json({ pending: true }, 202);
    return json({ token: await tokenFor(DB, found.email), newStamp: found.isNew, ...(await cardState(DB, found.email)) });
  }
  if (path === '/loyalty/card' && request.method === 'GET') {
    await scanIfStale(env, ctx);
    const email = await emailForToken(DB, url.searchParams.get('t'));
    if (!email) return json({ error: 'Card not found' }, 404);
    return json(await cardState(DB, email));
  }
  if (path === '/loyalty/find' && request.method === 'POST') {
    const text = await request.text();
    if (text.length > 1000) return json({ error: 'Request too large' }, 413);
    let input; try { input = JSON.parse(text); } catch { return json({ error: 'Bad request' }, 400); }
    const email = cleanEmail(input?.email);
    const receipt = String(input?.receipt || '').trim().replace(/^#/, '').toUpperCase();
    if (!email || !/^[A-Z0-9]{4,8}$/.test(receipt)) return json({ error: 'Enter the email you used at checkout and the receipt number from your Square receipt.' }, 400);
    await scanIfStale(env, ctx);
    const day = new Date().toISOString().slice(0, 10), key = 'tries:' + email + ':' + day;
    const tries = Number(await DB.prepare('SELECT v FROM meta WHERE k = ?').bind(key).first('v')) || 0;
    if (tries >= 8) return json({ error: 'Too many tries today. Email gourmandhouse@gmail.com and we’ll find your card.' }, 429);
    const match = await DB.prepare('SELECT order_id FROM stamps WHERE email = ? AND receipt = ?').bind(email, receipt).first('order_id');
    if (!match) {
      await DB.prepare('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)').bind(key, String(tries + 1)).run();
      return json({ error: 'We couldn’t match that email and receipt number. Check your Square receipt email and try again.' }, 404);
    }
    return json({ token: await tokenFor(DB, email), ...(await cardState(DB, email)) });
  }
  return json({}, 404);
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scanPayments(env));
  },
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    const allowed = new Set(['https://gourmandhouse.ca', 'https://www.gourmandhouse.ca', 'https://snipa416.github.io']);
    const headers = { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', 'Cache-Control': 'no-store' };
    if (origin && allowed.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
    if (origin && !allowed.has(origin)) return new Response('{}', { status: 403, headers });
    const path = new URL(request.url).pathname;
    const loyalty = path === '/loyalty/order' || path === '/loyalty/card' || path === '/loyalty/find';
    if (path !== '/stock' && path !== '/checkout' && !loyalty) return new Response('{}', { status: 404, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } });
    if (path === '/stock' && request.method !== 'GET') return new Response('{}', { status: 405, headers });
    if (path === '/checkout' && request.method !== 'GET' && request.method !== 'POST') return new Response('{}', { status: 405, headers });
    if (!env.SQUARE_ACCESS_TOKEN || !env.SQUARE_LOCATION_ID || !Number.isFinite(Date.parse(env.DROP_START)) ||
        !Number.isFinite(Date.parse(env.DROP_END)) || Date.parse(env.DROP_START) >= Date.parse(env.DROP_END)) {
      return new Response('{"error":"Stock service is not connected"}', { status: 503, headers });
    }
    if (loyalty) {
      if (request.method === 'POST' && (!origin || !allowed.has(origin))) return new Response('{}', { status: 403, headers });
      try { return await handleLoyalty(path, request, env, ctx, headers); }
      catch { return new Response('{"error":"Stamp cards are temporarily unavailable. Please try again soon."}', { status: 503, headers }); }
    }
    if (path === '/checkout') {
      // GET tells the website the cart is available. POST creates a Square checkout link.
      if (request.method === 'GET') return new Response('{"ready":true}', { headers });
      if (!origin || !allowed.has(origin)) return new Response('{}', { status: 403, headers });
      // Orders are refused until the drop window opens (DROP_START) and after it closes (DROP_END).
      if (Date.now() < Date.parse(env.DROP_START)) return new Response('{"error":"Ordering has not opened yet."}', { status: 403, headers });
      if (Date.now() >= Date.parse(env.DROP_END)) return new Response('{"error":"Ordering for this drop has closed."}', { status: 403, headers });
      try {
        const text = await request.text();
        if (text.length > 4000) return new Response('{"error":"Request too large"}', { status: 413, headers });
        let input;
        try { input = JSON.parse(text); } catch { return new Response('{"error":"Bad request"}', { status: 400, headers }); }
        try { buildCart(input); } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 400, headers }); }
        const { url, orderId } = await createCheckout(env, input);
        return new Response(JSON.stringify({ url, orderId }), { headers });
      } catch (e) {
        if (e.status === 409 || e.status === 400) return new Response(JSON.stringify({ error: e.message }), { status: e.status, headers });
        return new Response('{"error":"Checkout is temporarily unavailable. Please try again in a moment."}', { status: 503, headers });
      }
    }
    try {
      const key = [env.SQUARE_LOCATION_ID, env.DROP_START, env.DROP_END].join(':');
      if (!cached || cached.key !== key || Date.now() - cached.at > 15000) {
        cached = { key, at: Date.now(), data: await readStock(env) };
      }
      return new Response(JSON.stringify(cached.data), { headers });
    } catch {
      // Never log or return tokens, card information, customer details, or raw Square responses.
      return new Response('{"error":"Stock is temporarily unavailable"}', { status: 503, headers });
    }
  }
};
