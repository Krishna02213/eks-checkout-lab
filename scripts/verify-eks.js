// Public EKS integration test: cart cache, checkout, S3 document, fake test-mode payment,
// and the paid order event through SQS, the worker, and SNS.
const assert = require('node:assert/strict');
const https = require('node:https');
const { Resolver } = require('node:dns').promises;
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
// CI passes CHECKOUT_HOSTNAME; locally the hostname comes from the generated Helm values.
const hostname = process.env.CHECKOUT_HOSTNAME
  || JSON.parse(fs.readFileSync(path.join(root, 'charts/checkout-lab/values-aws.json'), 'utf8')).ingress.hostname;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  // Query public DNS explicitly to avoid an OS-cached negative DNS response.
  // HTTPS still validates the certificate against the configured hostname.
  const resolver = new Resolver();
  resolver.setServers(['1.1.1.1', '8.8.8.8']);
  const addresses = await resolver.resolve4(hostname);
  assert.ok(addresses.length, 'The website must have public DNS addresses');
  console.log(`Public DNS: ${hostname} -> ${addresses.join(', ')}`);
  function api(route, method = 'GET', body, raw = false) {
    const data = body === undefined ? undefined : raw ? Buffer.from(body) : Buffer.from(JSON.stringify(body));
    return new Promise((resolve, reject) => {
      const req = https.request({ hostname, path: route, method, family: 4,
        lookup: (_host, options, callback) => options?.all
          ? callback(null, addresses.map(address => ({ address, family: 4 })))
          : callback(null, addresses[0], 4),
        headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json',
          ...(data ? { 'Content-Length': data.length } : {}) },
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          try {
            const text = Buffer.concat(chunks).toString('utf8');
            resolve({ status: res.statusCode, body: (res.headers['content-type'] || '').includes('application/json') ? JSON.parse(text) : text });
          } catch (error) { reject(error); }
        });
      });
      req.setTimeout(15000, () => req.destroy(new Error('HTTPS request timed out')));
      req.on('error', reject);
      req.end(data);
    });
  }
  const config = JSON.parse(execFileSync('kubectl', ['--context', 'checkout-lab', '-n', 'checkout-lab',
    'get', 'configmap', 'checkout-lab-config', '-o', 'json'], { encoding: 'utf8' }));
  const ttl = Number(config.data.CART_CACHE_TTL_SECONDS);
  assert.ok(Number.isSafeInteger(ttl) && ttl > 0 && ttl <= 120, 'Expected a short cache TTL');
  assert.equal((await api('/')).status, 200);
  assert.equal((await api('/order/health')).body.database, 'up');
  console.log('PASS: website HTTPS and Order/RDS health');

  const cartId = `eks-smoke-${randomUUID()}`;
  const cartPath = `/api/cart/${cartId}`;
  const added = await api(`${cartPath}/items`, 'POST', { productId: 'notebook', quantity: 2 });
  assert.equal(added.status, 201);
  assert.equal(added.body.total, 39800);
  assert.equal((await api(cartPath)).body.source, 'postgres');
  assert.equal((await api(cartPath)).body.source, 'redis');
  console.log(`PASS: cart persisted in RDS and refilled Redis; waiting ${ttl + 2}s for natural expiry`);
  await wait((ttl + 2) * 1000);
  const expired = await api(cartPath);
  assert.equal(expired.body.source, 'postgres');
  assert.equal(expired.body.total, 39800);
  assert.equal((await api(cartPath)).body.source, 'redis');
  console.log('PASS: natural Redis expiry, RDS recovery, and Redis refill');

  const orderId = randomUUID();
  const checkout = await api(`${cartPath}/checkout`, 'POST', { requestId: orderId });
  assert.equal(checkout.status, 201);
  assert.equal(checkout.body.id, orderId);
  assert.equal(checkout.body.status, 'pending');
  assert.equal(checkout.body.total, 39800);
  assert.equal((await api(cartPath)).body.items.length, 0);
  const orderPath = `/order/${orderId}`;
  assert.equal((await api(`${orderPath}?cartId=${cartId}`)).body.status, 'pending');
  console.log('PASS: Cart called Order through Kubernetes DNS; pending order retrieved by ID');

  const document = `EKS integration test document\nOrder: ${orderId}\nPayment status: pending\n`;
  const upload = await api(`${orderPath}/document?cartId=${cartId}&filename=lab-test.txt`, 'PUT', document, true);
  assert.equal(upload.status, 200);
  assert.equal(upload.body.document.storage, 's3');
  const download = await api(`${orderPath}/document?cartId=${cartId}`);
  assert.equal(download.status, 200);
  assert.equal(download.body, document);
  assert.equal((await api(`${orderPath}/document?cartId=another-cart`)).status, 404);
  assert.equal((await api(`${orderPath}?cartId=${cartId}`)).body.status, 'pending');
  console.log('PASS: S3 document upload and exact retrieval through Order; incorrect cart denied');

  const paid = await api(`${orderPath}/payment?cartId=${cartId}`, 'POST', { outcome: 'success' });
  assert.equal(paid.status, 201);
  assert.equal(paid.body.status, 'paid');
  console.log(`PASS: fake test-mode payment ${paid.body.payment.id}; order marked paid in RDS`);
  let trace;
  for (let attempt = 0; attempt < 30; attempt++) {
    trace = (await api(`${orderPath}/trace?cartId=${cartId}`)).body;
    if (trace.sqs?.queueMessageId && trace.sns.some(receipt => receipt.eventId === orderId)) break;
    await wait(3000);
  }
  assert.ok(trace.sqs?.queueMessageId, 'The order.paid event must be published to SQS');
  const notification = trace.sns.find(receipt => receipt.eventId === orderId);
  assert.ok(notification, 'The worker must publish the order.paid notification to SNS');
  console.log(`PASS: order ${orderId} traced: RDS paid -> SQS ${trace.sqs.queueMessageId} -> SNS ${notification.snsMessageId}`);
  const result = { testedAt: new Date().toISOString(), hostname, cartId, orderId, status: 'paid',
    cacheExpiry: 'passed', checkout: 'passed', document: 'passed',
    payment: { provider: 'fakepay-test', paymentId: paid.body.payment.id },
    sqsMessageId: trace.sqs.queueMessageId, snsMessageId: notification.snsMessageId };
  fs.writeFileSync(path.join(root, 'eks-smoke-result.log'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
  console.log('Test records retained for the pod replacement check. Check the inbox for the "Order paid" email.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
