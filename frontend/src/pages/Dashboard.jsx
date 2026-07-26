import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Link } from 'react-router-dom';
import api from '../api';

function StatCard({ label, value, accent }) {
  return (
    <div className="bg-white rounded-xl border border-line p-5">
      <div className="text-xs font-medium text-ink/50 uppercase tracking-wide">{label}</div>
      <div className={`font-display font-700 text-2xl mt-1 ${accent || 'text-ink'}`}>{value}</div>
    </div>
  );
}

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [lowStock, setLowStock] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [trend, setTrend] = useState([]);
  const [register, setRegister] = useState(undefined);

  useEffect(() => {
    api.get('/dashboard/summary').then((r) => setSummary(r.data));
    api.get('/dashboard/low-stock').then((r) => setLowStock(r.data.slice(0, 6)));
    api.get('/dashboard/top-products?limit=6').then((r) => setTopProducts(r.data));
    api.get('/dashboard/sales-trend?days=14').then((r) => setTrend(
      r.data.map((d) => ({ ...d, label: new Date(d.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }))
    ));
    api.get('/cash-registers/current').then((r) => setRegister(r.data)).catch(() => setRegister(null));
  }, []);

  const fmt = (n) => `Rs ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

  return (
    <div className="p-4 md:p-8">
      <h1 className="font-display font-700 text-2xl mb-6">Dashboard</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Today's Sales" value={summary ? fmt(summary.today_sales) : '—'} />
        <StatCard label="Today's Profit" value={summary ? fmt(summary.today_profit) : '—'} accent="text-sage" />
        <StatCard label="Outstanding Credit" value={summary ? fmt(summary.outstanding_credit) : '—'} accent="text-rust" />
        <StatCard label="Low Stock Items" value={summary ? summary.low_stock_count : '—'} accent="text-rust" />
        <StatCard label="Total Stock" value={summary ? summary.total_stock : '—'} />
        <StatCard label="Customers" value={summary ? summary.total_customers : '—'} />
        <StatCard label="Suppliers" value={summary ? summary.total_suppliers : '—'} />
        <Link to="/cash-register" className="bg-white rounded-xl border border-line p-5 hover:border-rust/40 transition-colors">
          <div className="text-xs font-medium text-ink/50 uppercase tracking-wide">Cash Register</div>
          <div className={`font-display font-700 text-lg mt-1 ${register ? 'text-sage' : 'text-ink/30'}`}>
            {register === undefined ? '—' : register ? 'Open' : 'Closed'}
          </div>
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-line p-5 mb-6">
        <h2 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Sales Trend (14 days)</h2>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={trend}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2ded4" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(v) => fmt(v)} />
            <Line type="monotone" dataKey="total" stroke="#b5502e" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-line p-5">
          <h2 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Low Stock Alerts</h2>
          {lowStock.length === 0 ? (
            <div className="text-sm text-ink/40">Nothing running low.</div>
          ) : (
            <ul className="divide-y divide-line">
              {lowStock.map((p) => (
                <li key={p.id} className="py-2 flex justify-between text-sm">
                  <span>{p.name}</span>
                  <span className="text-rust font-mono">{p.current_stock} / min {p.minimum_stock}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border border-line p-5">
          <h2 className="font-display font-600 text-sm uppercase tracking-wide text-ink/60 mb-3">Top Selling Parts</h2>
          {topProducts.length === 0 ? (
            <div className="text-sm text-ink/40">No sales yet.</div>
          ) : (
            <ul className="divide-y divide-line">
              {topProducts.map((p) => (
                <li key={p.id} className="py-2 flex justify-between text-sm">
                  <span>{p.name}</span>
                  <span className="text-ink/50 font-mono">{p.qty_sold} sold</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
