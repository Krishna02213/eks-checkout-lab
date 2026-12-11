const products = [
  { id: 'notebook', name: 'Notebook', description: 'A place for your everyday ideas.', price: 19900, art: '<rect x="23" y="12" width="52" height="76" rx="5"/><path d="M35 12v76M45 34h20M45 46h20M45 58h14"/>' },
  { id: 'mug', name: 'Coffee mug', description: 'For your next coffee break.', price: 34900, art: '<path d="M20 30h48v38a16 16 0 0 1-16 16H36a16 16 0 0 1-16-16zM68 38h8a12 12 0 0 1 0 24h-8M32 12v8M45 8v12M58 12v8"/>' },
  { id: 'bag', name: 'Tote bag', description: 'Keep your essentials close.', price: 49900, art: '<path d="M22 34h56l6 54H16zM36 40V25a14 14 0 0 1 28 0v15"/>' },
];
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const validOrder = value => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
let cartId;
let checkoutRequest;
let busy = false;
let cartLoaded = false;
let cartSource = 'Connecting to Cart Service…';
let cart = { items: [], total: 0 };
let orders = [];
let foundOrder = null;
let ordersError = '';
try {
  cartId = localStorage.getItem('checkout-lab-cart-id');
  if (!cartId || !/^[a-zA-Z0-9_-]{1,80}$/.test(cartId)) {
    cartId = crypto.randomUUID();
    localStorage.setItem('checkout-lab-cart-id', cartId);
  }
  checkoutRequest = localStorage.getItem(`checkout-request:${cartId}`);
  if (checkoutRequest && !validOrder(checkoutRequest)) checkoutRequest = null;
} catch { cartId = null; }

function message(text, error = false) {
  const element = document.querySelector('#message');
  element.textContent = text;
  element.classList.toggle('error', error);
}
async function request(url, method = 'GET', body, raw = false) {
  let response;
  try {
    response = await fetch(url, {
      method, headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch { throw new Error('Could not reach the application services. Please retry shortly.'); }
  let result;
  try { result = await response.json(); }
  catch { throw new Error('The service returned an unexpected response. Please retry.'); }
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}
const cartUrl = suffix => `/api/cart/${encodeURIComponent(cartId)}${suffix || ''}`;
const orderUrl = (id, suffix = '') => `/order/${encodeURIComponent(id)}${suffix}?cartId=${encodeURIComponent(cartId)}`;
async function loadCart() {
  try {
    cart = await request(cartUrl());
    cartLoaded = true;
    cartSource = cart.source === 'redis' ? 'Loaded from Redis cache.' : 'Loaded from PostgreSQL. Saved carts are cached for 30 seconds.';
  } catch (error) {
    cartLoaded = false;
    cartSource = 'Cart unavailable. Check Cart Service, then select Reload cart.';
    throw error;
  }
}
async function loadOrders() {
  try {
    orders = (await request(`/order?cartId=${encodeURIComponent(cartId)}`)).orders;
    ordersError = '';
    if (foundOrder) foundOrder = orders.find(order => order.id === foundOrder.id) || foundOrder;
  } catch (error) { ordersError = error.message; throw error; }
}
async function run(action) {
  if (busy) return;
  if (!cartId) { message('Allow browser storage, then reload. The cart ID is needed to find your saved cart and orders.', true); return; }
  busy = true; render();
  try { await action(); }
  catch (error) { message(error.message, true); }
  finally { busy = false; render(); }
}
function render() {
  document.querySelector('#cart-id').textContent = cartId || 'Unavailable';
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  document.querySelector('#cart-count').textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
  document.querySelector('#cart-items').innerHTML = cart.items.length ? cart.items.map(item => `<div class="cart-item"><div class="item-top"><strong>${escapeHtml(item.name)}</strong><span>${money(item.subtotal)}</span></div><div class="item-bottom"><div class="quantity"><button data-change="-1" data-product="${escapeHtml(item.productId)}" aria-label="Decrease ${escapeHtml(item.name)} quantity">−</button><span aria-label="Quantity">${item.quantity}</span><button data-change="1" data-product="${escapeHtml(item.productId)}" aria-label="Increase ${escapeHtml(item.name)} quantity">+</button></div><button class="remove" data-remove="${escapeHtml(item.productId)}">Remove</button></div></div>`).join('') : `<p class="empty">${cartLoaded ? 'Your cart is empty.<br>Add an essential to get started.' : 'Waiting for Cart Service…'}</p>`;
  document.querySelector('#cart-total').textContent = money(cart.total);
  document.querySelector('#cart-source').textContent = cartSource;
  document.querySelector('#checkout').textContent = checkoutRequest ? 'Retry pending checkout' : 'Create order';
  document.querySelector('#checkout').disabled = busy || !cartLoaded || (!cart.items.length && !checkoutRequest);
  document.querySelector('#refresh-cart').disabled = busy || !cartId;
  document.querySelector('#refresh-orders').disabled = busy || !cartId;
  document.querySelectorAll('button[data-add], button[data-change], button[data-remove]').forEach(button => {
    const id = button.dataset.add || button.dataset.product;
    const item = cart.items.find(item => item.productId === id);
    button.disabled = busy || !cartLoaded || Boolean(checkoutRequest) || ((button.dataset.add || button.dataset.change === '1') && item?.quantity >= 99);
  });
  document.querySelector('#orders-error').textContent = ordersError;
  const shown = foundOrder && !orders.some(order => order.id === foundOrder.id) ? [foundOrder, ...orders] : orders;
  document.querySelector('#order-list').innerHTML = shown.length ? shown.map(order => `<article class="order" id="order-${escapeHtml(order.id)}"><h3 class="order-id">Order ${escapeHtml(order.id)}</h3><div class="order-details"><span>${escapeHtml(new Date(order.createdAt).toLocaleString())}</span><strong>${money(order.total)}</strong><span class="pending">${order.status === 'paid' ? 'Paid' : 'Pending payment'}</span></div><p>${order.status === 'paid' ? `<a class="download" href="/test-payment?orderId=${encodeURIComponent(order.id)}">View payment trace</a>` : ''}${order.status === 'pending' ? `<a class="download" href="/test-payment?orderId=${encodeURIComponent(order.id)}">Pay now (test mode)</a>` : ''}</p><ul class="order-items">${order.items.map(item => `<li>${escapeHtml(item.name)} × ${item.quantity} · ${money(item.subtotal)}</li>`).join('')}</ul><form class="document" data-upload="${escapeHtml(order.id)}"><label for="file-${escapeHtml(order.id)}">Order document · PDF or text, up to 1 MB</label><div class="upload-controls"><input id="file-${escapeHtml(order.id)}" type="file" name="document" accept="application/pdf,text/plain,.pdf,.txt" required><button type="submit">${order.document ? 'Replace document' : 'Upload document'}</button></div><p class="small">${order.document?.storage === 's3' ? 'Stored in private S3 storage.' : 'Upload and retrieve the document through Order Service.'}</p>${order.document ? `<p><a class="download" href="${escapeHtml(orderUrl(order.id, '/document'))}" download>Download ${escapeHtml(order.document.name)}</a></p>` : ''}</form></article>`).join('') : `<div class="panel"><p class="empty">${ordersError ? 'Orders could not be loaded. Select Refresh orders to retry.' : 'No orders yet. Add an item and select Create order.'}</p></div>`;
  document.querySelectorAll('#find-order input, #find-order button, .document input, .document button').forEach(element => { element.disabled = busy || !cartId; });
}
document.querySelector('#products').innerHTML = products.map(product => `<article class="product"><div class="product-art"><svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${product.art}</svg></div><div class="product-info"><h3>${product.name}</h3><p>${product.description}</p><strong class="price">${money(product.price)}</strong><button class="full" data-add="${product.id}" aria-label="Add ${product.name} to cart">Add to cart</button></div></article>`).join('');
document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button || button.disabled || button.form) return;
  if (button.id === 'refresh-cart') return run(async () => { await loadCart(); message('Cart loaded.'); });
  if (button.id === 'refresh-orders') return run(async () => { await loadOrders(); message('Orders refreshed.'); });
  if (button.dataset.add || button.dataset.change || button.dataset.remove) {
    return run(async () => {
      const id = button.dataset.add || button.dataset.product || button.dataset.remove;
      if (button.dataset.add) await request(cartUrl('/items'), 'POST', { productId: id, quantity: 1 });
      else {
        const quantity = button.dataset.remove ? 0 : cart.items.find(item => item.productId === id).quantity + Number(button.dataset.change);
        await request(cartUrl(`/items/${encodeURIComponent(id)}`), quantity <= 0 ? 'DELETE' : 'PUT', quantity <= 0 ? undefined : { quantity });
      }
      await loadCart(); message('Cart saved to PostgreSQL.');
    });
  }
  if (button.id === 'checkout') return run(async () => {
    if (!checkoutRequest) {
      checkoutRequest = crypto.randomUUID();
      try { localStorage.setItem(`checkout-request:${cartId}`, checkoutRequest); }
      catch { checkoutRequest = null; throw new Error('Could not save the checkout reference. Allow browser storage and retry.'); }
    }
    const order = await request(cartUrl('/checkout'), 'POST', { requestId: checkoutRequest });
    localStorage.removeItem(`checkout-request:${cartId}`);
    checkoutRequest = null;
    foundOrder = order;
    orders = [order, ...orders.filter(existing => existing.id !== order.id)];
    await loadCart();
    message(`Order ${order.id} created. Payment is pending; select Pay now (test mode) to pay.`);
    document.querySelector('#orders').scrollIntoView({ behavior: 'smooth' });
  });
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id === 'find-order') {
    event.preventDefault();
    const id = document.querySelector('#order-id').value.trim();
    if (!validOrder(id)) { message('Enter the complete order ID shown on your order.', true); return; }
    return run(async () => {
      foundOrder = await request(orderUrl(id));
      document.querySelector('#lookup-message').textContent = `Found order ${foundOrder.id}. Its details and document are shown below.`;
      message('Order found.');
    });
  }
  if (!form.dataset.upload) return;
  event.preventDefault();
  const id = form.dataset.upload;
  const file = form.querySelector('input[type=file]').files[0];
  if (!file || !file.size || file.size > 1024 * 1024 || !/\.(pdf|txt)$/i.test(file.name)) { message('Choose a nonempty PDF or text file up to 1 MB.', true); return; }
  return run(async () => {
    const order = await request(`${orderUrl(id, '/document')}&filename=${encodeURIComponent(file.name)}`, 'PUT', file, true);
    orders = orders.map(existing => existing.id === id ? order : existing);
    if (foundOrder?.id === id) foundOrder = order;
    message('Document uploaded. Use its download link to retrieve it.');
  });
});
render();
run(async () => {
  const results = await Promise.allSettled([loadCart(), loadOrders()]);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
});
