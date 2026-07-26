-- ============================================================
-- Spare Parts POS + Credit/Loan Management System
-- PostgreSQL Schema (V1)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------
-- USERS & ROLES
-- ------------------------------------------------------------
CREATE TABLE roles (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(50) UNIQUE NOT NULL   -- admin, manager, cashier, storekeeper
);

INSERT INTO roles (name) VALUES ('admin'), ('manager'), ('cashier'), ('storekeeper');

CREATE TABLE users (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(120) NOT NULL,
    email         VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role_id       INTEGER NOT NULL REFERENCES roles(id),
    is_active     BOOLEAN DEFAULT TRUE,
    created_at    TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- PRODUCT CATALOG
-- ------------------------------------------------------------
CREATE TABLE brands (
    id    SERIAL PRIMARY KEY,
    name  VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE product_categories (
    id    SERIAL PRIMARY KEY,
    name  VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE vehicle_makes (
    id    SERIAL PRIMARY KEY,
    name  VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE vehicle_models (
    id      SERIAL PRIMARY KEY,
    make_id INTEGER NOT NULL REFERENCES vehicle_makes(id),
    name    VARCHAR(100) NOT NULL,
    UNIQUE(make_id, name)
);

CREATE TABLE suppliers (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(150) NOT NULL,
    phone         VARCHAR(30),
    address       TEXT,
    opening_balance NUMERIC(14,2) DEFAULT 0,
    is_active     BOOLEAN DEFAULT TRUE,
    created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE products (
    id               SERIAL PRIMARY KEY,
    sku              VARCHAR(60) UNIQUE NOT NULL,
    barcode          VARCHAR(60) UNIQUE,
    name             VARCHAR(200) NOT NULL,
    category_id      INTEGER REFERENCES product_categories(id),
    brand_id         INTEGER REFERENCES brands(id),
    part_number      VARCHAR(100),
    purchase_price   NUMERIC(12,2) NOT NULL DEFAULT 0,
    selling_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
    wholesale_price  NUMERIC(12,2),
    current_stock    NUMERIC(12,2) NOT NULL DEFAULT 0,
    minimum_stock    NUMERIC(12,2) NOT NULL DEFAULT 0,
    warehouse_location VARCHAR(100),
    default_supplier_id INTEGER REFERENCES suppliers(id),
    warranty_days    INTEGER DEFAULT 0,
    is_active        BOOLEAN DEFAULT TRUE,
    created_at       TIMESTAMPTZ DEFAULT now(),
    updated_at       TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_products_name ON products USING GIN (to_tsvector('simple', name));

CREATE TABLE product_vehicle_compatibility (
    id          SERIAL PRIMARY KEY,
    product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    model_id    INTEGER NOT NULL REFERENCES vehicle_models(id) ON DELETE CASCADE,
    year_from   INTEGER,
    year_to     INTEGER
);

-- ------------------------------------------------------------
-- STOCK MOVEMENTS (audit trail for every inventory change)
-- ------------------------------------------------------------
CREATE TABLE stock_movements (
    id          BIGSERIAL PRIMARY KEY,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    change_qty  NUMERIC(12,2) NOT NULL,          -- +ve for in, -ve for out
    balance_after NUMERIC(12,2) NOT NULL,
    movement_type VARCHAR(30) NOT NULL,           -- purchase, sale, sale_return, purchase_return, adjustment
    reference_table VARCHAR(50),
    reference_id INTEGER,
    note        TEXT,
    created_by  INTEGER REFERENCES users(id),
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- CUSTOMERS
-- ------------------------------------------------------------
CREATE TABLE customers (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(150) NOT NULL,
    phone           VARCHAR(30),
    address         TEXT,
    cnic            VARCHAR(40),
    credit_limit    NUMERIC(14,2) DEFAULT 0,
    opening_balance NUMERIC(14,2) DEFAULT 0,
    current_balance NUMERIC(14,2) DEFAULT 0,      -- positive = customer owes shop
    notes           TEXT,
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE customer_vehicles (
    id          SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    make        VARCHAR(100),
    model       VARCHAR(100),
    year        INTEGER,
    registration_no VARCHAR(50)
);

-- Ledger of every financial transaction for a customer (credit sales, payments, opening bal, adjustments)
CREATE TABLE customer_transactions (
    id          BIGSERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    txn_date    DATE NOT NULL DEFAULT CURRENT_DATE,
    description VARCHAR(255),
    debit       NUMERIC(14,2) DEFAULT 0,   -- increases balance owed (sale on credit)
    credit      NUMERIC(14,2) DEFAULT 0,   -- decreases balance owed (payment)
    balance_after NUMERIC(14,2) NOT NULL,
    reference_table VARCHAR(50),
    reference_id INTEGER,
    created_by  INTEGER REFERENCES users(id),
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- SUPPLIER LEDGER
-- ------------------------------------------------------------
CREATE TABLE supplier_transactions (
    id          BIGSERIAL PRIMARY KEY,
    supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    txn_date    DATE NOT NULL DEFAULT CURRENT_DATE,
    description VARCHAR(255),
    debit       NUMERIC(14,2) DEFAULT 0,   -- purchase (increases payable)
    credit      NUMERIC(14,2) DEFAULT 0,   -- payment (decreases payable)
    balance_after NUMERIC(14,2) NOT NULL,
    reference_table VARCHAR(50),
    reference_id INTEGER,
    created_by  INTEGER REFERENCES users(id),
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- SALES / POS
-- ------------------------------------------------------------
CREATE TABLE sales (
    id             BIGSERIAL PRIMARY KEY,
    invoice_no     VARCHAR(30) UNIQUE NOT NULL,
    customer_id    INTEGER REFERENCES customers(id),
    sale_date      TIMESTAMPTZ DEFAULT now(),
    subtotal       NUMERIC(14,2) NOT NULL DEFAULT 0,
    discount       NUMERIC(14,2) NOT NULL DEFAULT 0,
    tax             NUMERIC(14,2) NOT NULL DEFAULT 0,
    total          NUMERIC(14,2) NOT NULL DEFAULT 0,
    paid_amount    NUMERIC(14,2) NOT NULL DEFAULT 0,
    credit_amount  NUMERIC(14,2) NOT NULL DEFAULT 0,
    payment_type   VARCHAR(20) NOT NULL DEFAULT 'cash', -- cash, credit, partial
    status         VARCHAR(20) NOT NULL DEFAULT 'completed', -- completed, void
    created_by     INTEGER REFERENCES users(id),
    created_at     TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE sale_items (
    id          BIGSERIAL PRIMARY KEY,
    sale_id     BIGINT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    qty         NUMERIC(12,2) NOT NULL,
    unit_price  NUMERIC(12,2) NOT NULL,
    line_discount NUMERIC(12,2) DEFAULT 0,
    line_total  NUMERIC(14,2) NOT NULL
);

CREATE TABLE sale_payments (
    id          BIGSERIAL PRIMARY KEY,
    sale_id     BIGINT REFERENCES sales(id),
    customer_id INTEGER REFERENCES customers(id),
    amount      NUMERIC(14,2) NOT NULL,
    method      VARCHAR(30) DEFAULT 'cash',  -- cash, bank, card
    payment_date TIMESTAMPTZ DEFAULT now(),
    note        TEXT,
    created_by  INTEGER REFERENCES users(id)
);

CREATE TABLE sales_returns (
    id          BIGSERIAL PRIMARY KEY,
    sale_id     BIGINT NOT NULL REFERENCES sales(id),
    return_date TIMESTAMPTZ DEFAULT now(),
    reason      TEXT,
    refund_amount NUMERIC(14,2) DEFAULT 0,
    created_by  INTEGER REFERENCES users(id)
);

CREATE TABLE sales_return_items (
    id          BIGSERIAL PRIMARY KEY,
    return_id   BIGINT NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
    sale_item_id BIGINT NOT NULL REFERENCES sale_items(id),
    product_id  INTEGER NOT NULL REFERENCES products(id),
    qty         NUMERIC(12,2) NOT NULL,
    condition   VARCHAR(30) DEFAULT 'resalable'
);

-- ------------------------------------------------------------
-- PURCHASES
-- ------------------------------------------------------------
CREATE TABLE purchases (
    id             BIGSERIAL PRIMARY KEY,
    purchase_no    VARCHAR(30) UNIQUE NOT NULL,
    supplier_id    INTEGER NOT NULL REFERENCES suppliers(id),
    purchase_date  TIMESTAMPTZ DEFAULT now(),
    subtotal       NUMERIC(14,2) NOT NULL DEFAULT 0,
    total          NUMERIC(14,2) NOT NULL DEFAULT 0,
    paid_amount    NUMERIC(14,2) NOT NULL DEFAULT 0,
    due_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
    created_by     INTEGER REFERENCES users(id),
    created_at     TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE purchase_items (
    id          BIGSERIAL PRIMARY KEY,
    purchase_id BIGINT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    qty         NUMERIC(12,2) NOT NULL,
    unit_cost   NUMERIC(12,2) NOT NULL,
    line_total  NUMERIC(14,2) NOT NULL
);

CREATE TABLE purchase_payments (
    id          BIGSERIAL PRIMARY KEY,
    purchase_id BIGINT REFERENCES purchases(id),
    supplier_id INTEGER REFERENCES suppliers(id),
    amount      NUMERIC(14,2) NOT NULL,
    method      VARCHAR(30) DEFAULT 'cash',
    payment_date TIMESTAMPTZ DEFAULT now(),
    created_by  INTEGER REFERENCES users(id)
);

-- ------------------------------------------------------------
-- FORMAL LOANS (separate from ordinary credit sales)
-- ------------------------------------------------------------
CREATE TABLE loans (
    id              SERIAL PRIMARY KEY,
    loan_no         VARCHAR(30) UNIQUE NOT NULL,
    customer_id     INTEGER NOT NULL REFERENCES customers(id),
    principal       NUMERIC(14,2) NOT NULL,
    interest_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_payable   NUMERIC(14,2) NOT NULL,
    duration_months INTEGER NOT NULL,
    installment_amount NUMERIC(14,2) NOT NULL,
    start_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    status          VARCHAR(20) DEFAULT 'active',   -- active, closed, defaulted
    created_by      INTEGER REFERENCES users(id),
    created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE loan_installments (
    id          SERIAL PRIMARY KEY,
    loan_id     INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    installment_no INTEGER NOT NULL,
    due_date    DATE NOT NULL,
    amount_due  NUMERIC(14,2) NOT NULL,
    amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0,
    status      VARCHAR(20) DEFAULT 'pending'   -- pending, paid, partial, overdue
);

CREATE TABLE loan_payments (
    id              SERIAL PRIMARY KEY,
    loan_id         INTEGER NOT NULL REFERENCES loans(id),
    installment_id  INTEGER REFERENCES loan_installments(id),
    amount          NUMERIC(14,2) NOT NULL,
    payment_date    TIMESTAMPTZ DEFAULT now(),
    created_by      INTEGER REFERENCES users(id)
);

-- ------------------------------------------------------------
-- EXPENSES
-- ------------------------------------------------------------
CREATE TABLE expense_categories (
    id    SERIAL PRIMARY KEY,
    name  VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE expenses (
    id          SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES expense_categories(id),
    amount      NUMERIC(14,2) NOT NULL,
    description TEXT,
    paid_from   VARCHAR(30) DEFAULT 'cash',
    expense_date DATE DEFAULT CURRENT_DATE,
    created_by  INTEGER REFERENCES users(id),
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- CASH REGISTER
-- ------------------------------------------------------------
CREATE TABLE cash_registers (
    id           SERIAL PRIMARY KEY,
    opened_by    INTEGER REFERENCES users(id),
    opening_cash NUMERIC(14,2) NOT NULL DEFAULT 0,
    opened_at    TIMESTAMPTZ DEFAULT now(),
    closed_by    INTEGER REFERENCES users(id),
    expected_cash NUMERIC(14,2),
    actual_cash  NUMERIC(14,2),
    difference   NUMERIC(14,2),
    closed_at    TIMESTAMPTZ,
    status       VARCHAR(20) DEFAULT 'open'  -- open, closed
);

CREATE TABLE cash_transactions (
    id          BIGSERIAL PRIMARY KEY,
    register_id INTEGER REFERENCES cash_registers(id),
    txn_type    VARCHAR(30) NOT NULL,   -- sale, credit_payment, expense, supplier_payment, adjustment
    amount      NUMERIC(14,2) NOT NULL, -- +ve in, -ve out
    reference_table VARCHAR(50),
    reference_id INTEGER,
    note        TEXT,
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- AUDIT LOG
-- ------------------------------------------------------------
CREATE TABLE audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    user_id     INTEGER REFERENCES users(id),
    action      VARCHAR(100) NOT NULL,
    entity_table VARCHAR(50),
    entity_id   INTEGER,
    old_value   JSONB,
    new_value   JSONB,
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- ------------------------------------------------------------
-- SETTINGS
-- ------------------------------------------------------------
CREATE TABLE settings (
    key    VARCHAR(100) PRIMARY KEY,
    value  TEXT
);

INSERT INTO settings (key, value) VALUES
    ('shop_name', 'My Spare Parts Shop'),
    ('shop_phone', ''),
    ('shop_address', ''),
    ('currency', 'PKR'),
    ('tax_percent', '0'),
    ('invoice_prefix', 'INV-');

-- ------------------------------------------------------------
-- Helpful indexes
-- ------------------------------------------------------------
CREATE INDEX idx_sales_customer ON sales(customer_id);
CREATE INDEX idx_sales_date ON sales(sale_date);
CREATE INDEX idx_customer_txn_customer ON customer_transactions(customer_id);
CREATE INDEX idx_stock_movements_product ON stock_movements(product_id);
CREATE INDEX idx_purchases_supplier ON purchases(supplier_id);
