// routes/orders.js
const express = require('express');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// POST /api/orders  - create an order from cart items (checkout)
// body: { items: [{ productId, quantity }], shippingName, shippingAddress }
router.post('/', requireAuth, (req, res) => {
  const { items, shippingName, shippingAddress, couponCode } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty.' });
  }
  if (!shippingName || !shippingAddress) {
    return res.status(400).json({ error: 'Shipping name and address are required.' });
  }

  // Validate products & stock, compute authoritative total server-side
  const resolvedItems = [];
  for (const item of items) {
    const qty = Number(item.quantity);
    if (!item.productId || !Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Invalid cart item.' });
    }
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId);
    if (!product) {
      return res.status(400).json({ error: `Product ${item.productId} no longer exists.` });
    }
    if (product.stock < qty) {
      return res.status(400).json({ error: `Not enough stock for "${product.name}". Only ${product.stock} left.` });
    }
    resolvedItems.push({ product, qty });
  }

  let total = resolvedItems.reduce((sum, { product, qty }) => sum + product.price * qty, 0);

  if (couponCode) {
    const coupon = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(couponCode.toUpperCase().trim());
    if (coupon) {
      let discount = 0;
      if (coupon.discount_type === 'percent') {
        discount = total * (coupon.discount_value / 100);
      } else if (coupon.discount_type === 'flat') {
        discount = Math.min(total, coupon.discount_value);
      }
      total = Math.max(0, total - discount);
    }
  }

  // Run as a transaction so order + items + stock updates stay consistent
  db.exec('BEGIN');
  try {
    const orderResult = db
      .prepare(
        'INSERT INTO orders (user_id, total, status, shipping_name, shipping_address) VALUES (?, ?, ?, ?, ?)'
      )
      .run(req.user.id, total, 'paid', shippingName, shippingAddress);

    const orderId = Number(orderResult.lastInsertRowid);
    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, product_name, price, quantity) VALUES (?, ?, ?, ?, ?)'
    );
    const decrementStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');

    for (const { product, qty } of resolvedItems) {
      insertItem.run(orderId, product.id, product.name, product.price, qty);
      decrementStock.run(qty, product.id);
    }

    db.exec('COMMIT');

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const orderItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    res.status(201).json({ order, items: orderItems });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Order creation failed:', err);
    res.status(500).json({ error: 'Could not process your order. Please try again.' });
  }
});

// GET /api/orders - order history for the logged-in user
router.get('/', requireAuth, (req, res) => {
  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);

  const itemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  const withItems = orders.map((order) => ({
    ...order,
    items: itemsStmt.all(order.id),
  }));

  res.json({ orders: withItems });
});

// GET /api/orders/:id - single order detail (must belong to the user)
router.get('/:id', requireAuth, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order || order.user_id !== req.user.id) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  res.json({ order, items });
});

module.exports = router;
