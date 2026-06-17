// public/js/orders.js
(async function () {
  const wrap = document.getElementById('orders-wrap');

  if (!Store.requireLogin('/orders.html')) return;

  function statusLabel(status) {
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  function orderCard(order) {
    return `
      <div class="receipt order-card">
        <div class="receipt-head">
          <div>
            <h2>Order #${order.id}</h2>
            <div class="order-id">${new Date(order.created_at + ' UTC').toLocaleString()}</div>
          </div>
          <span class="status-badge">${statusLabel(order.status)}</span>
        </div>
        ${order.items.map((item) => `
          <div class="receipt-line">
            <div class="info">
              <div class="name">${Store.escapeHtml(item.product_name)}</div>
              <div class="sub">${Store.formatPrice(item.price)} &times; ${item.quantity}</div>
            </div>
            <div class="line-total">${Store.formatPrice(item.price * item.quantity)}</div>
          </div>
        `).join('')}
        <div class="receipt-totals">
          <div class="row grand"><span>Total</span><span>${Store.formatPrice(order.total)}</span></div>
        </div>
      </div>
    `;
  }

  try {
    const { orders } = await Store.api('/orders');
    if (orders.length === 0) {
      wrap.innerHTML = `
        <div class="empty-state">
          <span class="eyebrow">No orders yet</span>
          <h2>You haven't placed an order.</h2>
          <p>Once you check out, your receipts will show up here.</p>
          <a class="btn btn-primary" href="/index.html">Browse products</a>
        </div>`;
      return;
    }
    wrap.innerHTML = orders.map(orderCard).join('');
  } catch (err) {
    wrap.innerHTML = `<div class="empty-state"><h2>Could not load orders.</h2><p>${Store.escapeHtml(err.message)}</p></div>`;
  }
})();
