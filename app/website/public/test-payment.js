const demoForm = document.querySelector('#demo-lookup');
const orderInput = document.querySelector('#demo-order-id');
const cartInput = document.querySelector('#demo-cart-id');
const summary = document.querySelector('#demo-summary');
const cardForm = document.querySelector('#card-form');
const payButton = document.querySelector('#pay-success');
const demoMessage = document.querySelector('#demo-message');
const demoResult = document.querySelector('#demo-result');
const tracePanel = document.querySelector('#trace');
let demoOrder;
let demoCart;
let loading = false;
let traceTimer;
const demoMoney = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
try { cartInput.value = localStorage.getItem('checkout-lab-cart-id') || ''; } catch { /* Manual entry remains available. */ }
orderInput.value = new URLSearchParams(window.location.search).get('orderId') || '';
const orderUrl = (suffix = '') => `/order/${encodeURIComponent(demoOrder.id)}${suffix}?cartId=${encodeURIComponent(demoCart)}`;

async function getDemoOrder(orderId, cartId) {
  const response = await fetch(`/order/${encodeURIComponent(orderId)}?cartId=${encodeURIComponent(cartId)}`, {
    signal: AbortSignal.timeout(15000), cache: 'no-store',
  });
  const order = await response.json();
  if (!response.ok) throw new Error(order.error || 'Could not load this order.');
  return order;
}
function showDemoOrder(order) {
  document.querySelector('#demo-reference').textContent = `Order ${order.id}`;
  document.querySelector('#demo-total').textContent = demoMoney(order.total);
  document.querySelector('#demo-status').textContent = order.status === 'paid'
    ? `Paid · ${order.payment?.id || ''}` : 'Pending payment';
  payButton.textContent = `Pay ${demoMoney(order.total)}`;
  cardForm.hidden = order.status === 'paid';
  const items = document.querySelector('#demo-items');
  items.replaceChildren();
  for (const item of order.items) {
    const row = document.createElement('li');
    row.textContent = `${item.name} × ${item.quantity} · ${demoMoney(item.subtotal)}`;
    items.append(row);
  }
  summary.hidden = false;
}
async function refreshTrace() {
  if (!demoOrder) return;
  try {
    const response = await fetch(orderUrl('/trace'), { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const trace = await response.json();
    if (!response.ok) return;
    const { order, sqs, sns } = trace;
    document.querySelector('#trace-rds').textContent = order.status === 'paid'
      ? `paid · payment ${order.payment.id} at ${new Date(order.payment.paidAt).toLocaleString()}` : 'pending';
    document.querySelector('#trace-sqs').textContent = !sqs ? 'No event yet'
      : sqs.queueMessageId ? `${sqs.eventType} · message ${sqs.queueMessageId}` : `${sqs.eventType} · waiting for relay to publish`;
    const paid = sns.filter(receipt => receipt.eventId === order.id);
    document.querySelector('#trace-sns').textContent = paid.length
      ? `sent · message ${paid[0].snsMessageId} at ${new Date(paid[0].notifiedAt).toLocaleString()}` : 'Waiting for worker';
    tracePanel.hidden = false;
    if (paid.length) clearInterval(traceTimer);
  } catch { /* The next refresh retries. */ }
}
function watchTrace() {
  clearInterval(traceTimer);
  refreshTrace();
  let runs = 0;
  traceTimer = setInterval(() => { if (++runs > 20) clearInterval(traceTimer); else refreshTrace(); }, 3000);
}
async function loadDemoOrder(event) {
  event?.preventDefault();
  if (loading) return;
  summary.hidden = true;
  tracePanel.hidden = true;
  clearInterval(traceTimer);
  demoOrder = null;
  demoResult.textContent = '';
  const id = orderInput.value.trim();
  const cartId = cartInput.value.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || !/^[a-zA-Z0-9_-]{1,80}$/.test(cartId)) {
    demoMessage.textContent = 'Enter a valid order ID and its matching cart reference.';
    return;
  }
  loading = true;
  demoMessage.textContent = 'Loading order…';
  try {
    demoOrder = await getDemoOrder(id, cartId);
    demoCart = cartId;
    showDemoOrder(demoOrder);
    demoMessage.textContent = demoOrder.status === 'paid' ? 'This order is already paid.' : 'Order loaded. Use the test card to pay.';
    if (demoOrder.status === 'paid') watchTrace();
  } catch (error) { demoMessage.textContent = error.name === 'TypeError' ? 'Could not reach Order Service. Try again.' : error.message; }
  finally { loading = false; }
}
async function pay(outcome) {
  if (!demoOrder || loading) return;
  loading = true;
  demoResult.textContent = outcome === 'success' ? 'Processing test payment…' : 'Simulating a declined payment…';
  try {
    // Only the chosen outcome is sent; the test card fields stay in the browser.
    const response = await fetch(orderUrl('/payment'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome }), signal: AbortSignal.timeout(15000),
    });
    const body = await response.json();
    if (!response.ok) {
      if (body.order) showDemoOrder(body.order);
      demoResult.textContent = body.error || 'Payment failed.';
      return;
    }
    demoOrder = body;
    showDemoOrder(demoOrder);
    demoResult.textContent = `Payment successful. Payment ID ${demoOrder.payment.id}. The order is paid; an order event is on its way to SQS.`;
    watchTrace();
  } catch { demoResult.textContent = 'Could not reach Order Service. The order was not changed; try again.'; }
  finally { loading = false; }
}
demoForm.addEventListener('submit', loadDemoOrder);
payButton.addEventListener('click', () => pay('success'));
document.querySelector('#pay-fail').addEventListener('click', () => pay('failure'));
document.querySelector('#trace-refresh').addEventListener('click', refreshTrace);
if (orderInput.value && cartInput.value) loadDemoOrder();
