// public/js/app.js
// Shared utilities used on every page: auth/cart state in localStorage,
// an authenticated fetch helper, nav rendering, and toast notifications.

const Store = (() => {
  const TOKEN_KEY = 'store_token';
  const USER_KEY = 'store_user';
  const CART_KEY = 'store_cart'; // array of { productId, quantity }

  function getToken() { return localStorage.getItem(TOKEN_KEY); }
  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
    catch { return null; }
  }
  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
  function isLoggedIn() { return !!getToken(); }

  function getCart() {
    try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); }
    catch { return []; }
  }
  function setCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartBadge();
  }
  function cartCount() {
    return getCart().reduce((sum, item) => sum + item.quantity, 0);
  }
  function addToCart(productId, quantity = 1) {
    const cart = getCart();
    const existing = cart.find((i) => i.productId === productId);
    if (existing) existing.quantity += quantity;
    else cart.push({ productId, quantity });
    setCart(cart);
  }
  function updateCartQuantity(productId, quantity) {
    let cart = getCart();
    if (quantity <= 0) {
      cart = cart.filter((i) => i.productId !== productId);
    } else {
      const item = cart.find((i) => i.productId === productId);
      if (item) item.quantity = quantity;
    }
    setCart(cart);
  }
  function removeFromCart(productId) {
    setCart(getCart().filter((i) => i.productId !== productId));
  }
  function clearCart() { setCart([]); }

  // Wraps fetch, attaches the auth header when present, and throws a
  // readable Error on non-2xx responses so callers can show it directly.
  async function api(path, options = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`/api${path}`, { ...options, headers });
    let data = null;
    try { data = await res.json(); } catch { /* no body */ }

    if (!res.ok) {
      const message = (data && data.error) || `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  }

  function updateCartBadge() {
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      el.textContent = cartCount();
      el.classList.remove('pop-anim');
      void el.offsetWidth; // trigger reflow
      el.classList.add('pop-anim');
    });
  }

  function renderNav() {
    const user = getUser();
    const slot = document.getElementById('nav-auth-slot');
    if (!slot) return;

    if (user) {
      const adminLink = user.is_admin === 1 ? '<a href="/admin.html">Admin Panel</a>' : '';
      slot.innerHTML = `
        <span style="color: var(--ink-soft)">Hi, ${escapeHtml(user.name.split(' ')[0])}</span>
        ${adminLink}
        <a href="/wishlist.html">Wishlist</a>
        <a href="/orders.html">Orders</a>
        <a href="#" id="logout-link">Log out</a>
      `;
      document.getElementById('logout-link').addEventListener('click', (e) => {
        e.preventDefault();
        clearSession();
        toast('Logged out.');
        renderNav();
        if (location.pathname.includes('orders.html') || location.pathname.includes('admin.html') || location.pathname.includes('wishlist.html')) {
          location.href = '/index.html';
        }
      });
    } else {
      slot.innerHTML = `<a href="/login.html">Log in</a><a href="/register.html">Sign up</a>`;
    }
    updateCartBadge();
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function formatPrice(n) {
    return `$${Number(n).toFixed(2)}`;
  }

  let toastTimer = null;
  function toast(message) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // requires the user to be logged in; redirects to login with a return path
  function requireLogin(returnTo) {
    if (!isLoggedIn()) {
      const next = encodeURIComponent(returnTo || location.pathname);
      location.href = `/login.html?next=${next}`;
      return false;
    }
    return true;
  }

  async function toggleWishlist(productId) {
    if (!isLoggedIn()) {
      toast('Please log in to add items to your wishlist.');
      return false;
    }
    try {
      const res = await api('/wishlist', {
        method: 'POST',
        body: JSON.stringify({ productId })
      });
      toast(res.message);
      return res.status; // 'added' or 'removed'
    } catch (err) {
      toast(err.message);
      return null;
    }
  }

  return {
    getToken, getUser, setSession, clearSession, isLoggedIn,
    getCart, setCart, cartCount, addToCart, updateCartQuantity, removeFromCart, clearCart,
    api, renderNav, escapeHtml, formatPrice, toast, requireLogin, toggleWishlist,
  };
})();

document.addEventListener('DOMContentLoaded', () => {
  Store.renderNav();
  
  // Inject Feedback Drawer
  const html = `
    <button class="floating-feedback-btn" id="open-feedback">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px;"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
      Feedback
    </button>
    <div class="drawer-overlay" id="feedback-overlay"></div>
    <div class="feedback-drawer" id="feedback-drawer">
      <div class="feedback-drawer-head">
        <h2>Send Feedback</h2>
        <button class="feedback-drawer-close" id="close-feedback">&times;</button>
      </div>
      <div class="feedback-drawer-body">
        <form id="feedback-form" class="field">
          <label for="feedback-text" style="color: var(--ink);">What's on your mind?</label>
          <textarea id="feedback-text" placeholder="Tell us how we can improve..." required style="margin-bottom: 16px;"></textarea>
          <button type="submit" class="btn btn-primary btn-block">Submit</button>
        </form>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', html);

  const btnOpen = document.getElementById('open-feedback');
  const btnClose = document.getElementById('close-feedback');
  const overlay = document.getElementById('feedback-overlay');
  const drawer = document.getElementById('feedback-drawer');
  const form = document.getElementById('feedback-form');

  function openDrawer() {
    overlay.classList.add('open');
    drawer.classList.add('open');
  }

  function closeDrawer() {
    overlay.classList.remove('open');
    drawer.classList.remove('open');
  }

  btnOpen.addEventListener('click', openDrawer);
  btnClose.addEventListener('click', closeDrawer);
  overlay.addEventListener('click', closeDrawer);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    closeDrawer();
    Store.toast('Thanks for your feedback! We appreciate it.');
    form.reset();
  });

  // Inject Chat Widget
  const chatHtml = `
    <button class="floating-chat-btn" id="open-chat">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
      Chat with AI
    </button>
    <div class="chat-widget" id="chat-widget">
      <div class="chat-head">
        <h3>Store Assistant</h3>
        <button class="chat-close" id="close-chat">&times;</button>
      </div>
      <div class="chat-body" id="chat-body">
        <div class="chat-msg bot">Hi there! I'm the AI store assistant. How can I help you today?</div>
      </div>
      <div class="chat-foot">
        <form class="chat-form" id="chat-form-ui">
          <input type="text" id="chat-input" placeholder="Type a message..." required autocomplete="off">
          <button type="submit">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
          </button>
        </form>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', chatHtml);

  const btnOpenChat = document.getElementById('open-chat');
  const btnCloseChat = document.getElementById('close-chat');
  const chatWidget = document.getElementById('chat-widget');
  const chatFormUI = document.getElementById('chat-form-ui');
  const chatInput = document.getElementById('chat-input');
  const chatBody = document.getElementById('chat-body');

  btnOpenChat.addEventListener('click', () => chatWidget.classList.add('open'));
  btnCloseChat.addEventListener('click', () => chatWidget.classList.remove('open'));

  function addMsg(text, sender) {
    const div = document.createElement('div');
    div.className = `chat-msg ${sender}`;
    div.textContent = text;
    chatBody.appendChild(div);
    chatBody.scrollTop = chatBody.scrollHeight;
  }

  chatFormUI.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;

    addMsg(text, 'user');
    chatInput.value = '';

    const typing = document.createElement('div');
    typing.className = 'chat-msg bot typing';
    typing.textContent = '...';
    chatBody.appendChild(typing);
    chatBody.scrollTop = chatBody.scrollHeight;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text })
      });
      const data = await res.json();
      typing.remove();
      addMsg(data.response || 'Sorry, I encountered an error.', 'bot');
    } catch (err) {
      typing.remove();
      addMsg('Network error. Please try again later.', 'bot');
    }
  });
});
