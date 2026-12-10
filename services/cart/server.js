const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
const express = require('express');
const { Pool } = require('pg');
const { createClient } = require('redis');

const products = require('../shared/catalog');
const pool = new Pool({
  host: process.env.POSTGRES_HOST || '127.0.0.1',
  port: Number(process.env.POSTGRES_PORT || 5432),
  user: process.env.POSTGRES_USER || 'checkout_lab',
  database: process.env.POSTGRES_DB || 'checkout_lab',
  password: process.env.POSTGRES_PASSWORD,
  connectionTimeoutMillis: 3000,
});
pool.on('error', () => console.error(JSON.stringify({ event: 'database_connection_error' })));
const redis = createClient({
  url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  socket: { connectTimeout: 3000, reconnectStrategy: false },
});
redis.on('error', () => console.warn(JSON.stringify({ event: 'redis_connection_error' })));
const ttl = Number(process.env.CART_CACHE_TTL_SECONDS || 30);
if (!Number.isSafeInteger(ttl) || ttl < 1) throw new Error('CART_CACHE_TTL_SECONDS must be a positive integer');
const key = cartId => `cart:${cartId}`;
const log = (event, cartId) => console.log(JSON.stringify({ event, cartId }));
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

async function cacheGet(cartId) {
  try { return redis.isReady ? await redis.get(key(cartId)) : null; }
  catch { log('cache_read_failed', cartId); return null; }
}
async function cacheSet(cartId, cart) {
  try { if (redis.isReady) await redis.set(key(cartId), JSON.stringify(cart), { EX: ttl }); }
  catch { log('cache_write_failed', cartId); }
}
async function cacheDelete(cartId) {
  try { if (redis.isReady) await redis.del(key(cartId)); }
  catch { log('cache_invalidation_failed', cartId); }
}
function responseCart(cartId, quantities) {
  const items = Object.entries(quantities).map(([productId, quantity]) => ({ productId, ...products[productId], quantity, subtotal: products[productId].price * quantity }));
  return { cartId, currency: 'INR', items, total: items.reduce((total, item) => total + item.subtotal, 0) };
}

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    let cache = 'unavailable';
    try { if (redis.isReady && await redis.ping() === 'PONG') cache = 'up'; } catch { /* Database remains authoritative. */ }
    res.json({ status: 'ok', database: 'up', cache });
  } catch { res.status(503).json({ status: 'unavailable', database: 'down' }); }
});

app.param('cartId', (req, res, next, cartId) => {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(cartId)) return res.status(400).json({ error: 'Use a cart ID of 1–80 letters, numbers, underscores, or hyphens.' });
  next();
});
app.get('/api/cart/:cartId', async (req, res) => {
  const { cartId } = req.params;
  res.set('Cache-Control', 'no-store');
  const cached = await cacheGet(cartId);
  if (cached) {
    try {
      const cart = JSON.parse(cached);
      log('cache_hit', cartId);
      return res.json({ ...cart, source: 'redis' });
    } catch { await cacheDelete(cartId); }
  }
  log('cache_miss', cartId);
  const result = await pool.query('SELECT items FROM carts WHERE cart_id = $1', [cartId]);
  const cart = responseCart(cartId, result.rows[0]?.items || {});
  // Do not cache nonexistent carts; no database record is needed until the first item.
  if (result.rowCount) await cacheSet(cartId, cart);
  log('database_read', cartId);
  res.json({ ...cart, source: 'postgres' });
});

// Lock the cart row so simultaneous writes from different replicas cannot lose items.
async function mutateCart(cartId, update) {
  const client = await pool.connect();
  let quantities;
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO carts (cart_id) VALUES ($1) ON CONFLICT DO NOTHING', [cartId]);
    const result = await client.query('SELECT items FROM carts WHERE cart_id = $1 FOR UPDATE', [cartId]);
    quantities = result.rows[0].items;
    update(quantities);
    await client.query('UPDATE carts SET items = $2::jsonb, updated_at = NOW() WHERE cart_id = $1', [cartId, JSON.stringify(quantities)]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  // Invalidate after a write. The next read loads the database and refills Redis.
  await cacheDelete(cartId);
  log('database_write', cartId);
  return responseCart(cartId, quantities);
}
app.post('/api/cart/:cartId/items', async (req, res) => {
  const { productId, quantity = 1 } = req.body || {};
  if (!Object.hasOwn(products, productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return res.status(400).json({ error: 'Provide a valid productId (notebook, mug, bag) and an integer quantity from 1 to 99.' });
  }
  const cart = await mutateCart(req.params.cartId, items => {
    const next = (items[productId] || 0) + quantity;
    if (next > 99) { const error = new Error('A product can have at most 99 items.'); error.status = 400; throw error; }
    items[productId] = next;
  });
  res.status(201).json(cart);
});
app.put('/api/cart/:cartId/items/:productId', async (req, res) => {
  const { quantity } = req.body || {};
  const { cartId, productId } = req.params;
  if (!Object.hasOwn(products, productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return res.status(400).json({ error: 'Provide a valid product and an integer quantity from 1 to 99.' });
  }
  res.json(await mutateCart(cartId, items => { items[productId] = quantity; }));
});
app.delete('/api/cart/:cartId/items/:productId', async (req, res) => {
  const { cartId, productId } = req.params;
  if (!Object.hasOwn(products, productId)) return res.status(400).json({ error: 'Unknown product.' });
  res.json(await mutateCart(cartId, items => { delete items[productId]; }));
});
app.post('/api/cart/:cartId/checkout', async (req, res) => {
  const { requestId } = req.body || {};
  if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return res.status(400).json({ error: 'A valid checkout requestId is required.' });
  }
  const { cartId } = req.params;
  const client = await pool.connect();
  let order;
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO carts (cart_id) VALUES ($1) ON CONFLICT DO NOTHING', [cartId]);
    const result = await client.query('SELECT items FROM carts WHERE cart_id = $1 FOR UPDATE', [cartId]);
    const quantities = result.rows[0].items;
    // Avoid holding two database locks across services: Order Service only locks its own table.
    const response = await fetch(`${process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:3002'}/order`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, cartId, items: Object.entries(quantities).map(([productId, quantity]) => ({ productId, quantity })) }),
      signal: AbortSignal.timeout(5000),
    });
    order = await response.json();
    if (!response.ok) {
      await client.query('ROLLBACK');
      return res.status(response.status === 400 ? 400 : 502).json({ error: order.error || 'Order Service could not create the order.' });
    }
    // A replay must not clear items added after the original checkout completed.
    const completed = await client.query('INSERT INTO cart_checkouts (request_id, cart_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING request_id', [requestId, cartId]);
    if (completed.rowCount) {
      // Preserve extra items added if an earlier attempt created the order but lost its response.
      for (const item of order.items) {
        const remaining = (quantities[item.productId] || 0) - item.quantity;
        if (remaining > 0) quantities[item.productId] = remaining;
        else delete quantities[item.productId];
      }
      await client.query('UPDATE carts SET items = $2::jsonb, updated_at = NOW() WHERE cart_id = $1', [cartId, JSON.stringify(quantities)]);
    }
    await client.query('COMMIT');
  } catch {
    await client.query('ROLLBACK');
    return res.status(502).json({ error: 'Checkout could not reach Order Service. Your cart is kept; retry checkout.' });
  } finally { client.release(); }
  await cacheDelete(cartId);
  console.log(JSON.stringify({ event: 'checkout_created', cartId, orderId: order.id }));
  res.status(201).json(order);
});
app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use((error, req, res, next) => {
  const status = error.status === 400 ? 400 : error.status === 413 ? 413 : 500;
  console.error(JSON.stringify({ event: 'request_error', cartId: req.params.cartId, status }));
  res.status(status).json({ error: status === 400 ? 'Invalid request or quantity limit exceeded.' : status === 413 ? 'Request too large.' : 'Cart Service could not complete the request.' });
});

let server;
async function start() {
  await pool.query(`CREATE TABLE IF NOT EXISTS carts (
    cart_id VARCHAR(80) PRIMARY KEY,
    items JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cart_checkouts (
    request_id UUID PRIMARY KEY, cart_id VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await redis.connect();
  const port = Number(process.env.CART_PORT || 3001);
  server = app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Cart Service: http://localhost:${port}`));
  server.on('error', async error => {
    console.error(`Cart Service could not listen (${error.code || 'unknown'}).`);
    await shutdown(1);
  });
}
async function shutdown(code = 0) {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  if (redis.isOpen) redis.destroy();
  await pool.end();
  process.exit(code);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
start().catch(async () => {
  console.error('Cart Service startup failed. Check PostgreSQL, Redis, and the .env settings.');
  await shutdown(1);
});
