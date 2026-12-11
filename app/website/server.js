const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/test-payment': ['test-payment.html', 'text/html; charset=utf-8'],
  '/test-payment.js': ['test-payment.js', 'text/javascript; charset=utf-8'],
};
const port = Number(process.env.PORT || 3000);
http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  // The browser uses one origin; forward Cart API requests to the separate service.
  const isCart = pathname === '/api/cart' || pathname.startsWith('/api/cart/');
  const isOrder = pathname === '/order' || pathname.startsWith('/order/');
  if (isCart || isOrder) {
    const serviceName = isCart ? 'Cart Service' : 'Order Service';
    const upstream = http.request({
      hostname: (isCart ? process.env.CART_API_HOST : process.env.ORDER_API_HOST) || '127.0.0.1', port: Number(isCart ? (process.env.CART_API_PORT || process.env.CART_PORT || 3001) : (process.env.ORDER_API_PORT || process.env.ORDER_PORT || 3002)),
      path: req.url, method: req.method,
      headers: { ...req.headers, host: '127.0.0.1', connection: 'close' },
    }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.on('error', () => res.destroy());
      response.pipe(res);
    });
    upstream.setTimeout(10000, () => upstream.destroy(new Error('Service timeout')));
    upstream.on('error', () => {
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `${serviceName} is unavailable. Start the local services with npm run dev.` }));
    });
    req.on('aborted', () => upstream.destroy());
    req.pipe(upstream);
    return;
  }
  const file = files[pathname];
  if (!file) { res.writeHead(404); res.end('Not found'); return; }
  try {
    const body = await fs.readFile(path.join(__dirname, 'public', file[0]));
    res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(500); res.end('Unable to load page');
  }
}).listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Checkout Lab: http://localhost:${port}`));
