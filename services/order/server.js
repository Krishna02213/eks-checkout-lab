const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
const express = require('express');
const { randomUUID } = require('node:crypto');
const { createPool, migrate } = require('../shared/database');
const { uploadDocument, downloadDocument, startEventRelay } = require('./cloud');
const products = require('../shared/catalog');

const pool = createPool();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const validCart = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const validOrder = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function publicOrder(row) {
  return { id: row.id, cartId: row.cart_id, items: row.items, total: row.total,
    currency: 'INR', status: row.status, createdAt: row.created_at,
    document: row.document_name ? { name: row.document_name, type: row.document_type, storage: row.document_key ? 's3' : 'postgres' } : null };
}
const columns = 'id, cart_id, items, total, status, created_at, document_name, document_type, document_key';
app.get('/order/live', (req, res) => res.json({ status: 'ok' }));
app.get('/order/health', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'up' }); }
  catch { res.status(503).json({ status: 'unavailable' }); }
});

// Cart Service calls this URL over HTTP; on EKS ORDER_SERVICE_URL will use Kubernetes DNS.
// The request UUID is also the order ID, making retries safe after a lost response.
app.post('/order', async (req, res) => {
  const { requestId, cartId, items } = req.body || {};
  if (!validOrder(requestId) || !validCart(cartId)) return res.status(400).json({ error: 'Invalid checkout request.' });
  const existing = await pool.query(`SELECT ${columns} FROM orders WHERE id = $1`, [requestId]);
  if (existing.rowCount) {
    if (existing.rows[0].cart_id !== cartId) return res.status(409).json({ error: 'Checkout ID already used.' });
    return res.json(publicOrder(existing.rows[0]));
  }
  if (!Array.isArray(items) || !items.length || items.length > 3 || new Set(items.map(p => p?.productId)).size !== items.length ||
    items.some(p => !p || !Object.hasOwn(products, p.productId) || !Number.isInteger(p.quantity) || p.quantity < 1 || p.quantity > 99)) {
    return res.status(400).json({ error: 'Your cart must contain valid items before checkout.' });
  }
  const snapshot = items.map(({ productId, quantity }) => ({ productId, ...products[productId], quantity, subtotal: products[productId].price * quantity }));
  const total = snapshot.reduce((sum, p) => sum + p.subtotal, 0);
  const inserted = await pool.query(`INSERT INTO orders (id, cart_id, items, total)
    VALUES ($1, $2, $3::jsonb, $4) ON CONFLICT (id) DO NOTHING RETURNING ${columns}`,
  [requestId, cartId, JSON.stringify(snapshot), total]);
  const row = inserted.rows[0] || (await pool.query(`SELECT ${columns} FROM orders WHERE id = $1`, [requestId])).rows[0];
  if (row.cart_id !== cartId) return res.status(409).json({ error: 'Checkout ID already used.' });
  console.log(JSON.stringify({ event: inserted.rowCount ? 'order_created' : 'order_replayed', orderId: row.id, cartId }));
  res.status(inserted.rowCount ? 201 : 200).json(publicOrder(row));
});

app.get('/order', async (req, res) => {
  if (!validCart(req.query.cartId)) return res.status(400).json({ error: 'A valid cartId is required.' });
  const result = await pool.query(`SELECT ${columns} FROM orders WHERE cart_id = $1 ORDER BY created_at DESC LIMIT 50`, [req.query.cartId]);
  res.json({ orders: result.rows.map(publicOrder) });
});
app.use('/order/:orderId', (req, res, next) => {
  if (!validOrder(req.params.orderId) || !validCart(req.query.cartId)) return res.status(400).json({ error: 'A valid order ID and cartId are required.' });
  next();
});
app.get('/order/:orderId', async (req, res) => {
  const result = await pool.query(`SELECT ${columns} FROM orders WHERE id = $1 AND cart_id = $2`, [req.params.orderId, req.query.cartId]);
  if (!result.rowCount) return res.status(404).json({ error: 'Order not found for this cart.' });
  res.json(publicOrder(result.rows[0]));
});
app.put('/order/:orderId/document', express.raw({ type: 'application/octet-stream', limit: '1mb' }), async (req, res) => {
  const name = req.query.filename;
  if (typeof name !== 'string' || name.length > 120 || /[\x00-\x1f\x7f/\\]/.test(name) || !/\.(pdf|txt)$/i.test(name) || !Buffer.isBuffer(req.body) || !req.body.length) {
    return res.status(400).json({ error: 'Upload a nonempty PDF or text file (maximum 1 MB).' });
  }
  const type = /\.pdf$/i.test(name) ? 'application/pdf' : 'text/plain';
  if ((type === 'application/pdf' && req.body.subarray(0, 5).toString() !== '%PDF-') ||
      (type === 'text/plain' && (req.body.includes(0) || !require('node:buffer').isUtf8(req.body)))) {
    return res.status(400).json({ error: 'The file contents do not match the selected document type.' });
  }
  const existing = await pool.query('SELECT id FROM orders WHERE id = $1 AND cart_id = $2', [req.params.orderId, req.query.cartId]);
  if (!existing.rowCount) return res.status(404).json({ error: 'Order not found for this cart.' });
  const objectKey = process.env.DOCUMENTS_BUCKET ? `orders/${req.params.orderId}/${randomUUID()}/${name}` : null;
  if (objectKey) await uploadDocument(objectKey, req.body, type);
  const result = await pool.query(`UPDATE orders SET document_name = $3, document_type = $4,
    document_data = $5, document_key = $6 WHERE id = $1 AND cart_id = $2 RETURNING ${columns}`,
  [req.params.orderId, req.query.cartId, name, type, objectKey ? null : req.body, objectKey]);
  if (!result.rowCount) return res.status(404).json({ error: 'Order not found for this cart.' });
  console.log(JSON.stringify({ event: 'document_uploaded', orderId: req.params.orderId, objectKey, storage: objectKey ? 's3' : 'postgres' }));
  res.json(publicOrder(result.rows[0]));
});
app.get('/order/:orderId/document', async (req, res) => {
  const result = await pool.query('SELECT document_name, document_type, document_data, document_key FROM orders WHERE id = $1 AND cart_id = $2', [req.params.orderId, req.query.cartId]);
  const row = result.rows[0];
  if (!row?.document_data && !row?.document_key) return res.status(404).json({ error: 'Document not found for this order.' });
  const content = row.document_key ? await downloadDocument(row.document_key) : row.document_data;
  res.set('Content-Type', row.document_type);
  res.set('X-Content-Type-Options', 'nosniff');
  const filename = encodeURIComponent(row.document_name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  res.set('Content-Disposition', `attachment; filename="order-document"; filename*=UTF-8''${filename}`);
  console.log(JSON.stringify({ event: 'document_downloaded', orderId: req.params.orderId }));
  res.send(content);
});
app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use((error, req, res, next) => {
  const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
  console.error(JSON.stringify({ event: 'order_request_error', status }));
  res.status(status).json({ error: status === 413 ? 'Document is too large. Maximum size is 1 MB.' : status === 400 ? 'Invalid request.' : 'Order Service could not complete the request.' });
});
let server;
let stopRelay = () => {};
async function start() {
  await migrate(pool, 'order', async client => {
  await client.query(`CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY, cart_id VARCHAR(80) NOT NULL,
    items JSONB NOT NULL, total INTEGER NOT NULL CHECK (total > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    document_name TEXT, document_type TEXT, document_data BYTEA
  )`);
  await client.query('ALTER TABLE orders ADD COLUMN IF NOT EXISTS document_key TEXT');
  await client.query('CREATE INDEX IF NOT EXISTS orders_cart_created_idx ON orders (cart_id, created_at DESC)');
  await client.query(`CREATE TABLE IF NOT EXISTS order_events (
    order_id UUID PRIMARY KEY REFERENCES orders(id), payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), published_at TIMESTAMPTZ, queue_message_id TEXT
  )`);
  });
  stopRelay = startEventRelay(pool);
  const port = Number(process.env.ORDER_PORT || 3002);
  server = app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Order Service: http://localhost:${port}`));
  server.on('error', () => { console.error('Order Service could not listen. Check ORDER_PORT.'); shutdown(1); });
}
async function shutdown(code = 0) {
  stopRelay();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await pool.end(); process.exit(code);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
start().catch(async () => { console.error('Order Service startup failed. Check PostgreSQL and .env.'); await shutdown(1); });
