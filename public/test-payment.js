const demoForm = document.querySelector('#demo-lookup');
const orderInput = document.querySelector('#demo-order-id');
const cartInput = document.querySelector('#demo-cart-id');
const summary = document.querySelector('#demo-summary');
const demoMessage = document.querySelector('#demo-message');
const demoResult = document.querySelector('#demo-result');
let demoOrder;
let demoCart;
let loading = false;
const demoMoney = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
try { cartInput.value = localStorage.getItem('checkout-lab-cart-id') || ''; } catch { /* Manual entry remains available. */ }
orderInput.value = new URLSearchParams(window.location.search).get('orderId') || '';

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
  document.querySelector('#demo-status').textContent = order.status === 'paid' ? 'Paid' : 'Pending payment';
  const items = document.querySelector('#demo-items');
  items.replaceChildren();
  for (const item of order.items) {
    const row = document.createElement('li');
    row.textContent = `${item.name} × ${item.quantity} · ${demoMoney(item.subtotal)}`;
    items.append(row);
  }
  summary.hidden = false;
}
async function loadDemoOrder(event) {
  event?.preventDefault();
  if (loading) return;
  summary.hidden = true;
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
    demoMessage.textContent = 'Order loaded. This is a practice checkout only.';
  } catch (error) { demoMessage.textContent = error.name === 'TypeError' ? 'Could not reach Order Service. Try again.' : error.message; }
  finally { loading = false; }
}
demoForm.addEventListener('submit', loadDemoOrder);
document.querySelector('#demo-continue').addEventListener('click', async () => {
  if (!demoOrder || loading) return;
  loading = true;
  demoResult.textContent = 'Checking the saved order…';
  try {
    // GET only: a practice click never changes payment state or emits an event.
    demoOrder = await getDemoOrder(demoOrder.id, demoCart);
    showDemoOrder(demoOrder);
    demoResult.textContent = `Demo walkthrough finished. No payment was processed. Saved status: ${demoOrder.status === 'paid' ? 'paid (unchanged)' : 'pending payment'}.`;
  } catch { demoResult.textContent = 'Could not check the order. No payment was processed. Try again.'; }
  finally { loading = false; }
});
document.querySelector('#demo-cancel').addEventListener('click', () => {
  if (loading) return;
  demoResult.textContent = 'Demo cancelled. No payment was processed; your order is unchanged.';
});
if (orderInput.value && cartInput.value) loadDemoOrder();
