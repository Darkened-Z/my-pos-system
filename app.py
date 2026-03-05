"""
Shop POS - Portable Point of Sale with SQLite Database
Run: python app.py
"""

import os
import sqlite3
import secrets
from functools import wraps
from flask import Flask, request, jsonify, send_from_directory
from contextlib import contextmanager
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__, static_folder='.')
app.secret_key = secrets.token_hex(32)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'pos.db')

# Simple token store (in production use Redis or DB)
tokens = {}  # token -> { user_id, role }


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def get_token():
    auth = request.headers.get('Authorization', '')
    if auth.startswith('Bearer '):
        return auth[7:]
    return request.cookies.get('token') or request.args.get('token')


def get_current_user():
    token = get_token()
    if not token or token not in tokens:
        return None
    return tokens[token]


def require_auth(f):
    @wraps(f)
    def inner(*args, **kwargs):
        user = get_current_user()
        if not user:
            return jsonify({'error': 'Unauthorized'}), 401
        request.current_user = user
        return f(*args, **kwargs)
    return inner


def require_admin(f):
    @wraps(f)
    def inner(*args, **kwargs):
        user = get_current_user()
        if not user:
            return jsonify({'error': 'Unauthorized'}), 401
        if user.get('role') != 'admin':
            return jsonify({'error': 'Admin only'}), 403
        request.current_user = user
        return f(*args, **kwargs)
    return inner


def init_db():
    with get_db() as conn:
        conn.executescript('''
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                sku TEXT,
                price REAL NOT NULL,
                stock INTEGER DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS sales (
                id TEXT PRIMARY KEY,
                sale_date TEXT NOT NULL,
                subtotal REAL NOT NULL,
                tax REAL NOT NULL,
                total REAL NOT NULL,
                user_id TEXT
            );
            CREATE TABLE IF NOT EXISTS sale_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sale_id TEXT NOT NULL,
                product_id TEXT NOT NULL,
                product_name TEXT NOT NULL,
                price REAL NOT NULL,
                qty INTEGER NOT NULL,
                FOREIGN KEY (sale_id) REFERENCES sales(id)
            );
        ''')
        # Migrate: add user_id to sales if missing
        try:
            conn.execute('ALTER TABLE sales ADD COLUMN user_id TEXT')
        except sqlite3.OperationalError:
            pass
        # Ensure default users exist (INSERT OR REPLACE resets password if they already exist)
        conn.execute(
            'INSERT OR REPLACE INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)',
            ('1', 'admin', generate_password_hash('admin123'), 'admin')
        )
        conn.execute(
            'INSERT OR REPLACE INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)',
            ('2', 'user', generate_password_hash('user123'), 'user')
        )
        cur = conn.execute('SELECT COUNT(*) FROM products')
        if cur.fetchone()[0] == 0:
            samples = [
                ('1', 'Water Bottle', 'WB001', 2.99, 50),
                ('2', 'Snack Bar', 'SB002', 1.49, 100),
                ('3', 'Coffee', 'CF003', 3.50, 75),
                ('4', 'Sandwich', 'SW004', 5.99, 30),
                ('5', 'Chips', 'CH005', 2.29, 60),
                ('6', 'Soda', 'SD006', 1.99, 80),
                ('7', 'Milk', 'ML007', 3.29, 40),
                ('8', 'Bread', 'BR008', 2.49, 25),
            ]
            conn.executemany(
                'INSERT INTO products (id, name, sku, price, stock) VALUES (?, ?, ?, ?, ?)',
                samples
            )


# ============ ROUTES ============
# NOTE: API routes must be registered BEFORE the catch-all <path:path> route

@app.before_request
def handle_options():
    """Respond to CORS preflight OPTIONS requests."""
    if request.method == 'OPTIONS':
        return '', 204

# ---- Auth ----
@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json(force=True, silent=True) or request.form or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''

    if not username:
        return jsonify({'error': 'Username required'}), 400

    with get_db() as conn:
        row = conn.execute(
            'SELECT id, username, role FROM users WHERE username = ?',
            (username,)
        ).fetchone()
    if not row:
        return jsonify({'error': 'Invalid credentials'}), 401

    user = {'id': row['id'], 'username': row['username'], 'role': row['role']}
    token = secrets.token_urlsafe(32)
    tokens[token] = user

    resp = jsonify({'token': token, 'user': user})
    resp.set_cookie('token', token, httponly=True, samesite='Lax')
    return resp


@app.route('/api/auth/logout', methods=['POST'])
@require_auth
def logout():
    token = get_token()
    if token and token in tokens:
        del tokens[token]
    resp = jsonify({'ok': True})
    resp.set_cookie('token', '', expires=0)
    return resp


@app.route('/api/auth/me')
@require_auth
def me():
    return jsonify(request.current_user)


# ---- Products (GET: all users, POST: admin only) ----
@app.route('/api/products', methods=['GET'])
@require_auth
def list_products():
    search = request.args.get('search', '').strip().lower()
    with get_db() as conn:
        if search:
            cur = conn.execute(
                'SELECT id, name, sku, price, stock FROM products '
                'WHERE LOWER(name) LIKE ? OR LOWER(sku) LIKE ?',
                (f'%{search}%', f'%{search}%')
            )
        else:
            cur = conn.execute('SELECT id, name, sku, price, stock FROM products ORDER BY name')
        rows = cur.fetchall()
    return jsonify([dict(r) for r in rows])


@app.route('/api/products', methods=['POST'])
@require_admin
def create_product():
    data = request.get_json()
    pid = data.get('id') or str(int(os.urandom(4).hex(), 16))
    name = data.get('name', '').strip()
    sku = data.get('sku', '').strip() or None
    price = float(data.get('price', 0))
    stock = int(data.get('stock', 0))

    if not name or price < 0:
        return jsonify({'error': 'Invalid product data'}), 400

    with get_db() as conn:
        conn.execute(
            'INSERT INTO products (id, name, sku, price, stock) VALUES (?, ?, ?, ?, ?)',
            (pid, name, sku, price, stock)
        )
    return jsonify({'id': pid, 'name': name, 'sku': sku, 'price': price, 'stock': stock})


# ---- Sales ----
@app.route('/api/sales', methods=['GET'])
@require_auth
def list_sales():
    user = get_current_user()
    with get_db() as conn:
        if user.get('role') == 'admin':
            cur = conn.execute(
                'SELECT id, sale_date as date, subtotal, tax, total, user_id FROM sales ORDER BY sale_date DESC LIMIT 100'
            )
        else:
            cur = conn.execute(
                'SELECT id, sale_date as date, subtotal, tax, total, user_id FROM sales WHERE user_id = ? ORDER BY sale_date DESC LIMIT 100',
                (user['id'],)
            )
        rows = cur.fetchall()
    return jsonify([dict(r) for r in rows])


@app.route('/api/sales/<sale_id>', methods=['GET'])
@require_auth
def get_sale(sale_id):
    user = get_current_user()
    with get_db() as conn:
        sale = conn.execute(
            'SELECT id, sale_date as date, subtotal, tax, total, user_id FROM sales WHERE id = ?',
            (sale_id,)
        ).fetchone()
        if not sale:
            return jsonify({'error': 'Sale not found'}), 404
        sale = dict(sale)
        if user.get('role') != 'admin' and sale.get('user_id') != user['id']:
            return jsonify({'error': 'Forbidden'}), 403
        items = conn.execute(
            'SELECT product_id as id, product_name as name, price, qty FROM sale_items WHERE sale_id = ?',
            (sale_id,)
        ).fetchall()
    sale['items'] = [dict(r) for r in items]
    return jsonify(sale)


@app.route('/api/sales', methods=['POST'])
@require_auth
def create_sale():
    user = get_current_user()
    data = request.get_json()
    sale_id = data.get('id') or f"S{data.get('timestamp', '')}"
    items = data.get('items', [])
    subtotal = float(data.get('subtotal', 0))
    tax = float(data.get('tax', 0))
    total = float(data.get('total', 0))

    if not items:
        return jsonify({'error': 'No items'}), 400

    with get_db() as conn:
        conn.execute(
            'INSERT INTO sales (id, sale_date, subtotal, tax, total, user_id) VALUES (?, datetime("now"), ?, ?, ?, ?)',
            (sale_id, subtotal, tax, total, user['id'])
        )
        for it in items:
            conn.execute(
                'INSERT INTO sale_items (sale_id, product_id, product_name, price, qty) VALUES (?, ?, ?, ?, ?)',
                (sale_id, it['id'], it['name'], it['price'], it['qty'])
            )
        for it in items:
            conn.execute(
                'UPDATE products SET stock = CASE WHEN stock - ? < 0 THEN 0 ELSE stock - ? END WHERE id = ?',
                (it['qty'], it['qty'], it['id'])
            )
    return jsonify({'id': sale_id, 'total': total})


# ---- Users (admin only) ----
@app.route('/api/users', methods=['GET'])
@require_admin
def list_users():
    with get_db() as conn:
        cur = conn.execute('SELECT id, username, role, created_at FROM users ORDER BY username')
        rows = cur.fetchall()
    return jsonify([dict(r) for r in rows])


@app.route('/api/users', methods=['POST'])
@require_admin
def create_user():
    data = request.get_json()
    uid = data.get('id') or str(int(os.urandom(4).hex(), 16))
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    role = (data.get('role') or 'user').lower()
    if role not in ('admin', 'user'):
        role = 'user'

    if not username or not password or len(password) < 4:
        return jsonify({'error': 'Username and password (min 4 chars) required'}), 400

    with get_db() as conn:
        exists = conn.execute('SELECT 1 FROM users WHERE username = ?', (username,)).fetchone()
        if exists:
            return jsonify({'error': 'Username already exists'}), 400
        conn.execute(
            'INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)',
            (uid, username, generate_password_hash(password), role)
        )
    return jsonify({'id': uid, 'username': username, 'role': role})


@app.route('/api/users/<uid>', methods=['DELETE'])
@require_admin
def delete_user(uid):
    if uid == get_current_user()['id']:
        return jsonify({'error': 'Cannot delete yourself'}), 400
    with get_db() as conn:
        conn.execute('DELETE FROM users WHERE id = ?', (uid,))
    return jsonify({'ok': True})


@app.route('/api/health')
def health():
    return jsonify({'status': 'ok', 'db': os.path.exists(DB_PATH)})


@app.route('/api/auth/test')
def auth_test():
    """Debug: verify API is reachable, no auth required."""
    with get_db() as conn:
        users = conn.execute('SELECT username FROM users').fetchall()
    return jsonify({'ok': True, 'users': [u[0] for u in users]})


# ---- Static (catch-all last) ----
@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/login')
def login_page():
    return send_from_directory('.', 'login.html')


@app.route('/<path:path>')
def static_files(path):
    return send_from_directory('.', path)


if __name__ == '__main__':
    init_db()
    print('Shop POS running - open in browser:')
    print('  http://127.0.0.1:5000')
    print('  http://localhost:5000')
    print('Default: admin/admin123  |  user/user123')
    app.run(host='0.0.0.0', port=5000, debug=False)
