import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';

export default function Expenses() {
  const toast = useToast();
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [form, setForm] = useState({ category_id: '', amount: '', description: '', paid_from: 'cash', expense_date: '' });
  const [saving, setSaving] = useState(false);

  const load = () => api.get('/expenses').then((r) => setExpenses(r.data));
  const loadCategories = () => api.get('/expenses/categories').then((r) => setCategories(r.data));
  useEffect(() => { load(); loadCategories(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/expenses', { ...form, category_id: form.category_id || null, amount: Number(form.amount) });
      toast.success('Expense logged.');
      setForm({ category_id: '', amount: '', description: '', paid_from: 'cash', expense_date: '' });
      setShowForm(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to log expense');
    } finally {
      setSaving(false);
    }
  };

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    try {
      await api.post('/expenses/categories', { name: newCategory.trim() });
      toast.success('Category added.');
      setNewCategory('');
      loadCategories();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add category');
    }
  };

  const total = expenses.reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="p-4 md:p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="font-display font-700 text-2xl">Expenses</h1>
        <button onClick={() => setShowForm((s) => !s)} className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md">
          {showForm ? 'Cancel' : '+ Log Expense'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="bg-white border border-line rounded-xl p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-ink/50 mb-1">Category</label>
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm bg-white">
              <option value="">— Select —</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="flex gap-2 mt-2">
              <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Add new category"
                className="flex-1 px-3 py-1.5 border border-line rounded-md text-xs" />
              <button type="button" onClick={addCategory} className="text-xs text-rust font-medium">Add</button>
            </div>
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">Amount</label>
            <input required type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">Paid From</label>
            <select value={form.paid_from} onChange={(e) => setForm({ ...form, paid_from: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm bg-white">
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">Date</label>
            <input type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm" />
          </div>
          <div className="col-span-2">
            <label className="block text-xs text-ink/50 mb-1">Description</label>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm" />
          </div>
          <div className="col-span-2">
            <button disabled={saving} className="bg-ink text-white text-sm px-4 py-2 rounded-md disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex justify-between items-center bg-paper">
          <span className="text-xs font-medium text-ink/50 uppercase tracking-wide">Expense History</span>
          <span className="text-sm font-mono font-semibold text-rust">Total: Rs {total.toLocaleString()}</span>
        </div>
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-ink/40 border-b border-line">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3">Paid From</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((e) => (
                        <tr key={e.id} className="border-b border-line last:border-0 hover:bg-paper/50">
                          <td className="px-4 py-3 text-xs text-ink/50">{new Date(e.expense_date).toLocaleDateString()}</td>
                          <td className="px-4 py-3">{e.category_name || '—'}</td>
                          <td className="px-4 py-3 text-ink/60">{e.description || '—'}</td>
                          <td className="px-4 py-3 capitalize text-xs">{e.paid_from}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(e.amount).toLocaleString()}</td>
                        </tr>
                      ))}
                      {expenses.length === 0 && (
                        <tr><td colSpan={5} className="px-4 py-8 text-center text-ink/30">No expenses logged yet.</td></tr>
                      )}
                    </tbody>
                  </table>
        </div>
      </div>
    </div>
  );
}
