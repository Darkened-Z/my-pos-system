// POS Application - Shop Sales (Database + Admin/User)
const API = '/api';
const TAX_RATE = 0.1;

let products = [];
let cart = [];
let sales = [];
let users = [];
let currentUser = null;

// DOM Elements
let productsGrid, productListGrid, cartItems, subtotalEl, taxEl, totalEl;
let checkoutBtn, clearCartBtn, addProductForm, addUserForm;
let salesList, usersList, receiptModal, receiptBody, receiptFooter, productSearch;
let userInfo, logoutBtn;

async function apiCall(method, path, body) {
  const opts = { method };
  opts.headers = opts.headers || {};
  const token = localStorage.getItem('pos_token');
  if (token) opts.headers['Authorization'] = 'Bearer ' + token;
  if (body) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(API + path, opts);
  if (res.status === 401) {
    localStorage.removeItem('pos_token');
    window.location.href = '/login.html';
    throw new Error('Unauthorized');
  }
  const text = await res.text();
  if (!res.ok) throw new Error(text || 'Request failed');
  return text ? JSON.parse(text) : {};
}

async function checkAuth() {
  const token = localStorage.getItem('pos_token');
  if (!token) {
    window.location.href = '/login.html';
    return;
  }
  try {
    try {
      currentUser = JSON.parse(localStorage.getItem('pos_user') || 'null');
    } catch (_) { currentUser = null; }
    if (!currentUser || !currentUser.username) {
      currentUser = await apiCall('GET', '/auth/me');
    }
    initDOM();
    setupUI();
  } catch (e) {
    localStorage.removeItem('pos_user');
    window.location.href = '/login.html';
  }
}

function initDOM() {
  productsGrid = document.getElementById('productsGrid');
  productListGrid = document.getElementById('productListGrid');
  cartItems = document.getElementById('cartItems');
  subtotalEl = document.getElementById('subtotal');
  taxEl = document.getElementById('tax');
  totalEl = document.getElementById('total');
  checkoutBtn = document.getElementById('checkoutBtn');
  clearCartBtn = document.getElementById('clearCartBtn');
  addProductForm = document.getElementById('addProductForm');
  addUserForm = document.getElementById('addUserForm');
  salesList = document.getElementById('salesList');
  usersList = document.getElementById('usersList');
  receiptModal = document.getElementById('receiptModal');
  receiptBody = document.getElementById('receiptBody');
  receiptFooter = document.getElementById('receiptFooter');
  productSearch = document.getElementById('productSearch');
  userInfo = document.getElementById('userInfo');
  logoutBtn = document.getElementById('logoutBtn');
}

function setupUI() {
  userInfo.textContent = currentUser.username + ' (' + currentUser.role + ')';
  userInfo.classList.remove('hidden');
  logoutBtn.classList.remove('hidden');

  if (currentUser.role === 'admin') {
    document.querySelectorAll('.tab-admin').forEach(el => el.classList.remove('hidden'));
  }

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      if (tab.dataset.tab) switchTab(tab.dataset.tab);
    });
  });
  document.getElementById('logoutBtn').addEventListener('click', logout);

  addProductForm?.addEventListener('submit', addProduct);
  addUserForm?.addEventListener('submit', addUser);
  checkoutBtn?.addEventListener('click', checkout);
  clearCartBtn?.addEventListener('click', clearCart);
  document.getElementById('closeReceiptBtn')?.addEventListener('click', closeReceipt);
  document.getElementById('printReceiptBtn')?.addEventListener('click', () => window.print());
  receiptModal?.addEventListener('click', (e) => {
    if (e.target === receiptModal) closeReceipt();
  });
  productSearch?.addEventListener('input', () => renderProducts(productSearch?.value));

  renderProducts().catch(() => {});
  updateCart();
}

async function logout() {
  try { await apiCall('POST', '/auth/logout'); } catch (e) {}
  localStorage.removeItem('pos_token');
  localStorage.removeItem('pos_user');
  window.location.href = '/login.html';
}

async function loadProducts() {
  const search = productSearch ? productSearch.value.trim() : '';
  const q = search ? `?search=${encodeURIComponent(search)}` : '';
  products = await apiCall('GET', '/products' + q);
  return products;
}

async function loadSales() {
  sales = await apiCall('GET', '/sales');
  return sales;
}

async function loadUsers() {
  users = await apiCall('GET', '/users');
  return users;
}

function formatPrice(amount) {
  return '$' + Number(amount).toFixed(2);
}

async function renderProducts(searchTerm) {
  await loadProducts();
  const term = (searchTerm || productSearch?.value || '').toLowerCase();
  const filtered = term
    ? products.filter(p =>
        p.name.toLowerCase().includes(term) ||
        (p.sku && p.sku.toLowerCase().includes(term))
      )
    : products;

  productsGrid.innerHTML = filtered.map(p => `
    <div class="product-card" data-id="${p.id}">
      <div class="product-name">${p.name}</div>
      <div class="product-price">${formatPrice(p.price)}</div>
      ${p.sku ? `<div class="product-sku">${p.sku}</div>` : ''}
    </div>
  `).join('');

  productsGrid.querySelectorAll('.product-card').forEach(card => {
    card.addEventListener('click', () => addToCart(card.dataset.id));
  });
}

function addToCart(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;
  const existing = cart.find(item => item.id === productId);
  if (existing) existing.qty += 1;
  else cart.push({ ...product, qty: 1 });
  updateCart();
}

function updateCartQty(productId, delta) {
  const item = cart.find(i => i.id === productId);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) cart = cart.filter(i => i.id !== productId);
  updateCart();
}

function removeFromCart(productId) {
  cart = cart.filter(i => i.id !== productId);
  updateCart();
}

function clearCart() {
  cart = [];
  updateCart();
}

function updateCart() {
  if (cart.length === 0) {
    cartItems.innerHTML = '<div class="cart-empty">Cart is empty. Click products to add.</div>';
    subtotalEl.textContent = formatPrice(0);
    taxEl.textContent = formatPrice(0);
    totalEl.textContent = formatPrice(0);
    checkoutBtn.disabled = true;
    return;
  }
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;
  cartItems.innerHTML = cart.map(item => `
    <div class="cart-item">
      <div class="cart-item-info">
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-qty-price">${item.qty} × ${formatPrice(item.price)}</div>
      </div>
      <div class="cart-item-actions">
        <button class="qty-btn" data-id="${item.id}" data-delta="-1">−</button>
        <span class="qty-display">${item.qty}</span>
        <button class="qty-btn" data-id="${item.id}" data-delta="1">+</button>
        <button class="qty-btn remove" data-id="${item.id}" data-remove>×</button>
      </div>
    </div>
  `).join('');
  subtotalEl.textContent = formatPrice(subtotal);
  taxEl.textContent = formatPrice(tax);
  totalEl.textContent = formatPrice(total);
  checkoutBtn.disabled = false;
  cartItems.querySelectorAll('.qty-btn[data-delta]').forEach(btn => {
    btn.addEventListener('click', () => updateCartQty(btn.dataset.id, parseInt(btn.dataset.delta)));
  });
  cartItems.querySelectorAll('.qty-btn[data-remove]').forEach(btn => {
    btn.addEventListener('click', () => removeFromCart(btn.dataset.id));
  });
}

async function checkout() {
  if (cart.length === 0) return;
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;
  const saleId = 'S' + Date.now();
  const payload = {
    id: saleId,
    items: cart.map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
    subtotal,
    tax,
    total,
  };
  try {
    await apiCall('POST', '/sales', payload);
    const sale = { id: saleId, date: new Date().toISOString(), items: payload.items, subtotal, tax, total };
    clearCart();
    showReceipt(sale);
    await renderProducts(productSearch?.value);
  } catch (err) {
    alert('Checkout failed: ' + err.message);
  }
}

function showReceipt(sale) {
  receiptBody.innerHTML = `
    <div class="receipt-line"><span>Sale ID:</span><span>${sale.id}</span></div>
    <div class="receipt-line"><span>Date:</span><span>${new Date(sale.date).toLocaleString()}</span></div>
    <div style="margin: 1rem 0; border-top: 1px dashed var(--border); padding-top: 0.5rem;"></div>
    ${sale.items.map(i => `
      <div class="receipt-line">
        <span>${i.name} × ${i.qty}</span>
        <span>${formatPrice(i.price * i.qty)}</span>
      </div>
    `).join('')}
    <div class="receipt-line" style="margin-top: 0.5rem;"><span>Subtotal:</span><span>${formatPrice(sale.subtotal)}</span></div>
    <div class="receipt-line"><span>Tax:</span><span>${formatPrice(sale.tax)}</span></div>
    <div class="receipt-line" style="font-weight: 700; margin-top: 0.5rem;"><span>Total:</span><span>${formatPrice(sale.total)}</span></div>
  `;
  receiptFooter.textContent = 'Thank you for your purchase!';
  receiptModal.classList.add('open');
}

function closeReceipt() {
  receiptModal.classList.remove('open');
}

function renderProductList() {
  productListGrid.innerHTML = products.map(p => `
    <div class="product-card">
      <div class="product-name">${p.name}</div>
      <div class="product-price">${formatPrice(p.price)}</div>
      ${p.sku ? `<div class="product-sku">${p.sku}</div>` : ''}
      ${p.stock !== undefined ? `<div class="product-sku">Stock: ${p.stock}</div>` : ''}
    </div>
  `).join('');
}

async function addProduct(e) {
  e.preventDefault();
  const form = e.target;
  const name = form.name.value.trim();
  const sku = form.sku.value.trim();
  const price = parseFloat(form.price.value);
  const stock = parseInt(form.stock.value) || 0;
  if (!name || isNaN(price) || price < 0) return;
  try {
    const created = await apiCall('POST', '/products', { name, sku, price, stock });
    products.push(created);
    form.reset();
    renderProductList();
    await renderProducts(productSearch?.value);
  } catch (err) {
    alert('Failed to add product: ' + err.message);
  }
}

async function renderSales() {
  await loadSales();
  if (sales.length === 0) {
    salesList.innerHTML = '<div class="cart-empty">No sales yet.</div>';
    return;
  }
  salesList.innerHTML = sales.slice(0, 50).map(s => `
    <div class="sale-card">
      <div class="sale-header">
        <span class="sale-id">${s.id}</span>
        <span class="sale-date">${new Date(s.date).toLocaleString()}</span>
      </div>
      <div class="sale-total">${formatPrice(s.total)}</div>
      <button class="view-receipt-btn" data-id="${s.id}">View Receipt</button>
    </div>
  `).join('');
  salesList.querySelectorAll('.view-receipt-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        const sale = await apiCall('GET', '/sales/' + btn.dataset.id);
        sale.date = sale.date || sale.sale_date;
        showReceipt(sale);
      } catch (err) {
        alert('Failed to load receipt: ' + err.message);
      }
    });
  });
}

async function renderUsers() {
  await loadUsers();
  if (users.length === 0) {
    usersList.innerHTML = '<div class="cart-empty">No users.</div>';
    return;
  }
  usersList.innerHTML = users.map(u => `
    <div class="sale-card user-card" style="display: flex; justify-content: space-between; align-items: center;">
      <div>
        <span class="sale-id">${u.username}</span>
        <span class="sale-date">${u.role}</span>
      </div>
      ${u.id !== currentUser.id ? `<button class="view-receipt-btn delete-user-btn" data-id="${u.id}">Delete</button>` : ''}
    </div>
  `).join('');
  usersList.querySelectorAll('.delete-user-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this user?')) return;
      try {
        await apiCall('DELETE', '/users/' + btn.dataset.id);
        renderUsers();
      } catch (err) {
        alert('Failed: ' + err.message);
      }
    });
  });
}

async function addUser(e) {
  e.preventDefault();
  const form = e.target;
  const username = form.username.value.trim();
  const password = form.password.value;
  const role = form.role.value;
  if (!username || !password) return;
  try {
    const created = await apiCall('POST', '/users', { username, password, role });
    users.push(created);
    form.reset();
    renderUsers();
  } catch (err) {
    try {
      const d = JSON.parse(err.message);
      alert('Failed: ' + (d.error || err.message));
    } catch (_) {
      alert('Failed: ' + err.message);
    }
  }
}

function switchTab(tabName) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  const active = document.querySelector(`[data-tab="${tabName}"]`);
  if (active) active.classList.add('active');

  document.querySelector('.pos-panel')?.classList.toggle('hidden', tabName !== 'pos');
  document.querySelector('.cart-panel')?.classList.toggle('hidden', tabName !== 'pos');
  document.querySelector('.products-panel')?.classList.toggle('hidden', tabName !== 'products');
  document.querySelector('.sales-panel')?.classList.toggle('hidden', tabName !== 'sales');
  document.querySelector('.users-panel')?.classList.toggle('hidden', tabName !== 'users');

  if (tabName === 'pos') {
    document.querySelector('main').style.gridTemplateColumns = '1fr 380px';
  } else {
    document.querySelector('main').style.gridTemplateColumns = '1fr';
  }

  if (tabName === 'products') loadProducts().then(renderProductList);
  if (tabName === 'sales') renderSales();
  if (tabName === 'users') renderUsers();
}

// Start
checkAuth();
