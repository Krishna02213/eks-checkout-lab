const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');
require('dotenv').config({ quiet: true });
const { Pool } = require('pg');
const { createClient } = require('redis');
const root = path.resolve(__dirname, '..');
const carts = [];
let child;
let base;
let pool;
let redis;
let logs = '';
async function freePort() {
  const server = net.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve)); return port;
}
async function api(url, method = 'GET', body, raw = false) {
  const response = await fetch(base + url, { method,
    headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const type = response.headers.get('content-type') || '';
  return { status: response.status, body: type.includes('application/json') ? await response.json() : await response.text(), headers: response.headers };
}
function newCart() { const id = 'test-' + randomUUID(); carts.push(id); return id; }
before(async () => {
  const port = await freePort(); const cartPort = await freePort(); const orderPort = await freePort();
  base = `http://127.0.0.1:${port}`;
  pool = new Pool({ host: process.env.POSTGRES_HOST || '127.0.0.1', port: Number(process.env.POSTGRES_PORT || 5432), user: process.env.POSTGRES_USER || 'checkout_lab', database: process.env.POSTGRES_DB || 'checkout_lab', password: process.env.POSTGRES_PASSWORD });
  redis = createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
  await redis.connect();
  child = spawn(process.execPath, ['scripts/dev.js'], { cwd: root, env: { ...process.env, PORT: String(port), CART_PORT: String(cartPort), CART_API_PORT: String(cartPort), ORDER_PORT: String(orderPort), ORDER_API_PORT: String(orderPort), ORDER_SERVICE_URL: `http://127.0.0.1:${orderPort}` }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', data => { logs += data; }); child.stderr.on('data', data => { logs += data; });
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await api('/order/health')).status === 200 && (await api('/api/cart/readiness-check')).status === 200) return;
    } catch { /* Waiting for listeners. */ }
    if (child.exitCode !== null) throw new Error(logs);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Local services did not become ready. ' + logs);
});
after(async () => {
  if (child && child.exitCode === null) { const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited; }
  if (pool) {
    for (const id of carts) {
      await pool.query('DELETE FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE cart_id = $1)', [id]);
      await pool.query('DELETE FROM orders WHERE cart_id = $1', [id]);
      await pool.query('DELETE FROM cart_checkouts WHERE cart_id = $1', [id]);
      await pool.query('DELETE FROM carts WHERE cart_id = $1', [id]);
      if (redis?.isOpen) await redis.del(`cart:${id}`);
    }
    await pool.end();
  }
  if (redis?.isOpen) redis.destroy();
});

test('cart persistence, Redis TTL, checkout replay, document upload and retrieval', async () => {
  const cartId = newCart();
  const cartPath = `/api/cart/${cartId}`;
  assert.equal((await api('/')).status, 200);
  assert.equal((await api(cartPath + '/items', 'POST', { productId: 'notebook', quantity: 2 })).status, 201);
  let cart = (await api(cartPath)).body;
  assert.equal(cart.total, 39800); assert.equal(cart.source, 'postgres');
  assert.equal((await api(cartPath)).body.source, 'redis');
  assert.ok(await redis.ttl(`cart:${cartId}`) > 0);
  await redis.pExpire(`cart:${cartId}`, 1); await new Promise(resolve => setTimeout(resolve, 20));
  cart = (await api(cartPath)).body;
  assert.equal(cart.source, 'postgres'); assert.equal(cart.total, 39800);
  assert.equal((await api(cartPath + '/items', 'POST', { productId: 'mug', quantity: -1 })).status, 400);
  await Promise.all(Array.from({ length: 4 }, () => api(cartPath + '/items', 'POST', { productId: 'mug', quantity: 1 })));
  assert.equal((await api(cartPath)).body.items.find(item => item.productId === 'mug').quantity, 4);
  const requestId = randomUUID();
  const checkout = await api(cartPath + '/checkout', 'POST', { requestId });
  assert.equal(checkout.status, 201); assert.equal(checkout.body.status, 'pending');
  assert.equal(checkout.body.total, 179400); assert.equal(checkout.body.id, requestId);
  assert.equal((await api(cartPath)).body.items.length, 0);
  await api(cartPath + '/items', 'POST', { productId: 'bag', quantity: 1 });
  const replay = await api(cartPath + '/checkout', 'POST', { requestId });
  assert.equal(replay.body.id, requestId);
  assert.equal((await api(cartPath)).body.items[0].productId, 'bag');
  assert.equal((await api(`/order?cartId=${cartId}`)).body.orders.length, 1);
  const orderPath = `/order/${requestId}`;
  assert.equal((await api(`${orderPath}?cartId=${cartId}`)).body.total, 179400);
  assert.equal((await api(`${orderPath}?cartId=another-cart`)).status, 404);
  const text = 'Order ' + requestId + '\nLocal lab document.\n';
  const upload = await api(`${orderPath}/document?cartId=${cartId}&filename=invoice.txt`, 'PUT', Buffer.from(text), true);
  assert.equal(upload.status, 200); assert.equal(upload.body.document.name, 'invoice.txt');
  const download = await api(`${orderPath}/document?cartId=${cartId}`);
  assert.equal(download.status, 200); assert.equal(download.body, text);
  assert.match(download.headers.get('content-disposition'), /attachment/);
  assert.equal((await api(`${orderPath}/document?cartId=another-cart`)).status, 404);
  assert.equal((await api(`${orderPath}/document?cartId=${cartId}&filename=fake.pdf`, 'PUT', Buffer.from('not a PDF'), true)).status, 400);
  assert.equal((await api(`${orderPath}/document?cartId=${cartId}&filename=large.txt`, 'PUT', Buffer.alloc(1024 * 1024 + 1, 65), true)).status, 413);
  const saved = await pool.query('SELECT document_data, status FROM orders WHERE id=$1', [requestId]);
  assert.equal(saved.rows[0].document_data.toString(), text); assert.equal(saved.rows[0].status, 'pending');
  await api(cartPath + '/items/bag', 'DELETE');
  assert.equal((await api(cartPath + '/checkout', 'POST', { requestId: randomUUID() })).status, 400);
  assert.equal((await api(cartPath + '/checkout', 'POST', { requestId: 'bad' })).status, 400);
});

test('fake test-mode payment marks the order paid and records one order.paid event', async () => {
  const cartId = newCart();
  await api(`/api/cart/${cartId}/items`, 'POST', { productId: 'mug', quantity: 2 });
  const orderId = randomUUID();
  assert.equal((await api(`/api/cart/${cartId}/checkout`, 'POST', { requestId: orderId })).status, 201);
  const pay = `/order/${orderId}/payment?cartId=${cartId}`;
  assert.equal((await api(pay, 'POST', { outcome: 'maybe' })).status, 400);
  assert.equal((await api(`/order/${orderId}/payment?cartId=another-cart`, 'POST', { outcome: 'success' })).status, 404);
  const declined = await api(pay, 'POST', { outcome: 'failure' });
  assert.equal(declined.status, 402); assert.equal(declined.body.order.status, 'pending');
  const paid = await api(pay, 'POST', { outcome: 'success' });
  assert.equal(paid.status, 201); assert.equal(paid.body.status, 'paid');
  assert.match(paid.body.payment.id, /^fakepay_/);
  const replay = await api(pay, 'POST', { outcome: 'success' });
  assert.equal(replay.status, 200); assert.equal(replay.body.payment.id, paid.body.payment.id);
  const events = await pool.query('SELECT payload FROM order_events WHERE order_id = $1', [orderId]);
  assert.equal(events.rowCount, 1);
  assert.deepEqual(events.rows[0].payload, { type: 'order.paid', eventId: orderId, orderId, paymentId: paid.body.payment.id });
  const trace = await api(`/order/${orderId}/trace?cartId=${cartId}`);
  assert.equal(trace.status, 200); assert.equal(trace.body.order.status, 'paid'); assert.equal(trace.body.sqs.eventType, 'order.paid');
});

test('frontend cart, checkout, order lookup and upload call the real local services', async () => {
  const id = newCart();
  const storage = new Map([['checkout-lab-cart-id', id]]);
  const elements = new Map(); const handlers = {};
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, { textContent: '', innerHTML: '', value: '', classList: { toggle() {} }, scrollIntoView() {} });
      return elements.get(selector);
    },
    querySelectorAll() { return []; },
    addEventListener(name, handler) { handlers[name] = handler; },
  };
  const globals = { document, Intl, Date, crypto: { randomUUID }, AbortSignal,
    fetch: (url, options) => fetch(base + url, options),
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) } };
  const context = vm.createContext(globals);
  vm.runInContext(fs.readFileSync(path.join(root, 'website/public/app.js'), 'utf8'), context);
  for (let count = 0; vm.runInContext('busy', context) && count < 100; count++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(vm.runInContext('cartLoaded', context), true);
  const click = (dataset, buttonId) => handlers.click({ target: { closest: () => ({ dataset, id: buttonId, type: 'submit', form: null }) } });
  await click({ add: 'notebook' }); assert.match(elements.get('#cart-total').textContent, /199\.00/);
  await click({ change: '1', product: 'notebook' }); assert.match(elements.get('#cart-total').textContent, /398\.00/);
  await click({}, 'checkout');
  const order = (await api(`/order?cartId=${id}`)).body.orders[0];
  assert.ok(order); assert.equal(order.status, 'pending');
  assert.match(elements.get('#cart-total').textContent, /0\.00/);
  assert.match(elements.get('#order-list').innerHTML, new RegExp(order.id));
  assert.equal(storage.has(`checkout-request:${id}`), false);
  elements.set('#order-id', { value: order.id });
  await handlers.submit({ target: { id: 'find-order' }, preventDefault() {} });
  assert.match(elements.get('#lookup-message').textContent, new RegExp(order.id));
  const file = new File(['frontend document'], 'order.txt', { type: 'text/plain' });
  await handlers.submit({ target: { dataset: { upload: order.id }, querySelector: () => ({ files: [file] }) }, preventDefault() {} });
  assert.match(elements.get('#order-list').innerHTML, /Download order.txt/);
  assert.equal((await api(`/order/${order.id}/document?cartId=${id}`)).body, 'frontend document');
  // Loading the page again obtains cart and order data from the backend using the same ID.
  const reloaded = vm.createContext({ ...globals });
  vm.runInContext(fs.readFileSync(path.join(root, 'website/public/app.js'), 'utf8'), reloaded);
  for (let count = 0; vm.runInContext('busy', reloaded) && count < 100; count++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(elements.get('#order-list').innerHTML, /Download order.txt/);
});
