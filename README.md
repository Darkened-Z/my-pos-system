# Shop POS - Portable Point of Sale System

A portable, web-based Point of Sale (POS) system with **SQLite database**. Copy the folder anywhere and run—the database file travels with the app.

## Features

- **Login** – Admin and user accounts with role-based access
- **Admin Panel** – Products, Sales, Users management (admin only)
- **User Panel** – POS only (make sales, view own sales)
- **POS Screen** – Click products to add to cart, adjust quantities, complete sales
- **Product Management** – Add new products with name, SKU, price, and stock
- **Sales History** – View past transactions and receipts
- **Receipts** – View detailed receipts after each sale
- **Search** – Quickly find products by name or SKU
- **Tax** – Automatic 10% tax calculation on checkout
- **SQLite Database** – All data in `pos.db` (single file, no setup)
- **Portable** – Copy the whole folder to USB/different PC and run

## How to Run

1. **Install Python** (3.8+) if not already installed
2. **Install dependencies:**
   ```
   pip install -r requirements.txt
   ```
3. **Start the app:**
   ```
   python app.py
   ```
4. Open **http://127.0.0.1:5000** in your browser

**Quick start:** Double-click `start.bat` (starts server + opens browser)

### "Site can't be reached"?
- **Server must be running** – Run `python app.py` or `start.bat` first, keep the window open
- **Wait a few seconds** – Server needs time to start, then refresh the page
- **Firewall** – If Windows asks to allow Python, click "Allow"
- **Try:** http://127.0.0.1:5000 or http://localhost:5000

## Portable Use

1. Copy the entire `pos-shop` folder (including `pos.db` if it exists) to a USB drive or another PC
2. Run `pip install -r requirements.txt` then `python app.py`
3. Data persists in `pos.db`—copy it along with the folder to keep your products and sales

## Usage

1. **Login** – Use admin or user credentials
2. **POS Tab** – (All users) Click products to add to cart, complete sales
3. **Products Tab** – (Admin) Add products: name, SKU, price, stock
4. **Sales Tab** – (Admin) All sales; (User) Own sales only
5. **Users Tab** – (Admin) Add/delete users, assign admin or user role

## Tech Stack

- Python, Flask
- SQLite database (`pos.db`)
- HTML5, CSS3, JavaScript
