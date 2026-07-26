import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import api from '../api';
import { useAuthUser, hasRole } from '../auth';

const TABS = ['Sales', 'Inventory', 'Financial', 'Credit', 'Supplier'];

function Table({ columns, rows, empty = 'No data.' }) {
  return (
    <div className="bg-white border border-line rounded-xl overflow-hidden">
      <div className="overflow-x-auto scroll-touch">
        <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                    {columns.map((c) => <th key={c.key} className={`px-4 py-3 ${c.right ? 'text-right' : ''}`}>{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      {columns.map((c) => (
                        <td key={c.key} className={`px-4 py-2.5 ${c.right ? 'text-right font-mono' : ''}`}>
                          {c.fmt ? c.fmt(r[c.key], r) : r[c.key]}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan={columns.length} className="px-4 py-8 text-center text-ink/30">{empty}</td></tr>}
                </tbody>
              </table>
      </div>
    </div>
  );
}

const money = (n) => `Rs ${Number(n || 0).toLocaleString()}`;

function SalesReports() {
  const [byProduct, setByProduct] = useState([]);
  const [byCustomer, setByCustomer] = useState([]);
  const [byCategory, setByCategory] = useState([]);
  const [byEmployee, setByEmployee] = useState([]);
  const [cashVsCredit, setCashVsCredit] = useState([]);

  useEffect(() => {
    api.get('/reports/sales/by-product').then((r) => setByProduct(r.data));
    api.get('/reports/sales/by-customer').then((r) => setByCustomer(r.data));
    api.get('/reports/sales/by-category').then((r) => setByCategory(r.data));
    api.get('/reports/sales/by-employee').then((r) => setByEmployee(r.data));
    api.get('/reports/sales/cash-vs-credit').then((r) => setCashVsCredit(r.data));
  }, []);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-line rounded-xl p-5">
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Cash vs Credit</h3>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={cashVsCredit}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2ded4" />
            <XAxis dataKey="payment_type" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip formatter={(v) => money(v)} />
            <Bar dataKey="total" fill="#b5502e" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Sales by Product</h3>
          <Table columns={[
            { key: 'name', label: 'Part' },
            { key: 'qty_sold', label: 'Qty', right: true },
            { key: 'revenue', label: 'Revenue', right: true, fmt: money },
          ]} rows={byProduct.slice(0, 20)} />
        </div>
        <div>
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Sales by Customer</h3>
          <Table columns={[
            { key: 'name', label: 'Customer' },
            { key: 'invoices', label: 'Invoices', right: true },
            { key: 'total', label: 'Total', right: true, fmt: money },
          ]} rows={byCustomer.slice(0, 20)} />
        </div>
        <div>
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Sales by Category</h3>
          <Table columns={[
            { key: 'category', label: 'Category' },
            { key: 'qty_sold', label: 'Qty', right: true },
            { key: 'revenue', label: 'Revenue', right: true, fmt: money },
          ]} rows={byCategory} />
        </div>
        <div>
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Sales by Employee</h3>
          <Table columns={[
            { key: 'name', label: 'Employee' },
            { key: 'invoices', label: 'Invoices', right: true },
            { key: 'total', label: 'Total', right: true, fmt: money },
          ]} rows={byEmployee} />
        </div>
      </div>
    </div>
  );
}

function InventoryReports() {
  const [valuation, setValuation] = useState({ items: [], totals: {} });
  const [lowStock, setLowStock] = useState([]);
  const [deadStock, setDeadStock] = useState([]);
  const [fastMoving, setFastMoving] = useState([]);

  useEffect(() => {
    api.get('/reports/inventory/valuation').then((r) => setValuation(r.data));
    api.get('/reports/inventory/low-stock').then((r) => setLowStock(r.data));
    api.get('/reports/inventory/dead-stock').then((r) => setDeadStock(r.data));
    api.get('/reports/inventory/fast-moving').then((r) => setFastMoving(r.data));
  }, []);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-line rounded-xl p-5">
          <div className="text-xs text-ink/40 uppercase">Stock Cost Value</div>
          <div className="font-display font-700 text-2xl mt-1">{money(valuation.totals.cost_value)}</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-5">
          <div className="text-xs text-ink/40 uppercase">Stock Retail Value</div>
          <div className="font-display font-700 text-2xl mt-1 text-sage">{money(valuation.totals.retail_value)}</div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Low Stock</h3>
          <Table columns={[
            { key: 'name', label: 'Part' },
            { key: 'current_stock', label: 'Stock', right: true },
            { key: 'minimum_stock', label: 'Min', right: true },
          ]} rows={lowStock} empty="Nothing running low." />
        </div>
        <div>
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Fast Moving (30d)</h3>
          <Table columns={[
            { key: 'name', label: 'Part' },
            { key: 'qty_sold', label: 'Qty Sold', right: true },
          ]} rows={fastMoving} />
        </div>
        <div className="col-span-1 md:col-span-2">
          <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Dead Stock (90d no sales)</h3>
          <Table columns={[
            { key: 'name', label: 'Part' },
            { key: 'current_stock', label: 'Stock on Hand', right: true },
          ]} rows={deadStock} empty="No dead stock." />
        </div>
      </div>
    </div>
  );
}

function FinancialReports() {
  const [summary, setSummary] = useState(null);
  const [cashFlow, setCashFlow] = useState([]);

  useEffect(() => {
    api.get('/reports/financial/summary').then((r) => setSummary(r.data)).catch(() => setSummary('forbidden'));
    api.get('/reports/financial/cash-flow').then((r) => setCashFlow(r.data)).catch(() => {});
  }, []);

  if (summary === 'forbidden') {
    return <div className="text-sm text-ink/40 bg-white border border-line rounded-xl p-6">Financial reports are restricted to admins and managers.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-line rounded-xl p-5">
          <div className="text-xs text-ink/40 uppercase">Revenue</div>
          <div className="font-display font-700 text-xl mt-1">{summary ? money(summary.revenue) : '—'}</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-5">
          <div className="text-xs text-ink/40 uppercase">COGS</div>
          <div className="font-display font-700 text-xl mt-1">{summary ? money(summary.cogs) : '—'}</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-5">
          <div className="text-xs text-ink/40 uppercase">Gross Profit</div>
          <div className="font-display font-700 text-xl mt-1 text-sage">{summary ? money(summary.gross_profit) : '—'}</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-5">
          <div className="text-xs text-ink/40 uppercase">Net Profit</div>
          <div className="font-display font-700 text-xl mt-1 text-sage">{summary ? money(summary.net_profit) : '—'}</div>
        </div>
      </div>
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Cash Flow by Type</h3>
        <Table columns={[
          { key: 'txn_type', label: 'Type' },
          { key: 'total', label: 'Net Amount', right: true, fmt: money },
        ]} rows={cashFlow} />
      </div>
    </div>
  );
}

function CreditReports() {
  const [outstanding, setOutstanding] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [installments, setInstallments] = useState([]);
  const [aging, setAging] = useState([]);

  useEffect(() => {
    api.get('/reports/credit/outstanding').then((r) => setOutstanding(r.data));
    api.get('/reports/credit/overdue').then((r) => setOverdue(r.data));
    api.get('/reports/credit/loan-installments?status=pending').then((r) => setInstallments(r.data));
    api.get('/reports/credit/aging').then((r) => setAging(r.data));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Credit Aging</h3>
        <Table columns={[
          { key: 'name', label: 'Customer' },
          { key: 'b_0_30', label: '0–30 Days', right: true, fmt: money },
          { key: 'b_31_60', label: '31–60', right: true, fmt: money },
          { key: 'b_61_90', label: '61–90', right: true, fmt: money },
          { key: 'b_90_plus', label: '90+', right: true, fmt: money },
          { key: 'total', label: 'Total', right: true, fmt: money },
        ]} rows={aging} empty="No outstanding customer credit." />
      </div>
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Outstanding Balances</h3>
        <Table columns={[
          { key: 'name', label: 'Customer' },
          { key: 'current_balance', label: 'Due', right: true, fmt: money },
          { key: 'credit_limit', label: 'Credit Limit', right: true, fmt: money },
        ]} rows={outstanding} />
      </div>
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Overdue Invoices (30+ days)</h3>
        <Table columns={[
          { key: 'invoice_no', label: 'Invoice' },
          { key: 'customer_name', label: 'Customer' },
          { key: 'age_days', label: 'Age (days)', right: true },
          { key: 'due', label: 'Due', right: true, fmt: money },
        ]} rows={overdue} empty="No overdue invoices." />
      </div>
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Pending Loan Installments</h3>
        <Table columns={[
          { key: 'loan_no', label: 'Loan' },
          { key: 'customer_name', label: 'Customer' },
          { key: 'due_date', label: 'Due Date', fmt: (v) => new Date(v).toLocaleDateString() },
          { key: 'amount_due', label: 'Amount Due', right: true, fmt: money },
        ]} rows={installments} empty="No pending installments." />
      </div>
    </div>
  );
}

function SupplierReports() {
  const [payable, setPayable] = useState([]);
  const [purchases, setPurchases] = useState([]);

  useEffect(() => {
    api.get('/reports/suppliers/payable').then((r) => setPayable(r.data));
    api.get('/reports/suppliers/purchases').then((r) => setPurchases(r.data));
  }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Outstanding Payables</h3>
        <Table columns={[
          { key: 'name', label: 'Supplier' },
          { key: 'total_payable', label: 'Payable', right: true, fmt: money },
        ]} rows={payable} empty="No outstanding payables." />
      </div>
      <div>
        <h3 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Purchases by Supplier</h3>
        <Table columns={[
          { key: 'name', label: 'Supplier' },
          { key: 'purchases', label: 'Invoices', right: true },
          { key: 'total', label: 'Total', right: true, fmt: money },
        ]} rows={purchases} />
      </div>
    </div>
  );
}

export default function Reports() {
  const [tab, setTab] = useState('Sales');
  const user = useAuthUser();
  const tabs = TABS.filter((t) => t !== 'Financial' || hasRole(user, 'admin', 'manager'));

  return (
    <div className="p-4 md:p-8">
      <h1 className="font-display font-700 text-2xl mb-6">Reports</h1>
      <div className="flex gap-1 mb-6 border-b border-line">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === t ? 'border-rust text-rust' : 'border-transparent text-ink/50 hover:text-ink'}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Sales' && <SalesReports />}
      {tab === 'Inventory' && <InventoryReports />}
      {tab === 'Financial' && <FinancialReports />}
      {tab === 'Credit' && <CreditReports />}
      {tab === 'Supplier' && <SupplierReports />}
    </div>
  );
}
