import { useEffect, useState } from 'react';
import api from '../api';
import { useAuthUser, hasRole } from '../auth.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

const emptyForm = {
  sku: '', barcode: '', name: '', category_id: '', brand_id: '', part_number: '',
  purchase_price: '', selling_price: '', wholesale_price: '',
  current_stock: '', minimum_stock: '', warehouse_location: '', warranty_days: '',
};

function printBarcode(product) {
  const w = window.open('', '_blank', 'width=400,height=300');
  w.document.write(`
    <html><head><title>${product.sku}</title></head>
    <body style="font-family: monospace; text-align:center; padding:24px;">
      <div style="font-size:14px; font-weight:600;">${product.name}</div>
      <div style="font-size:28px; letter-spacing:4px; margin:12px 0;">*${product.barcode || product.sku}*</div>
      <div style="font-size:13px;">${product.barcode || product.sku}</div>
      <div style="font-size:13px; margin-top:6px;">Rs ${Number(product.selling_price).toLocaleString()}</div>
      <script>window.onload = () => window.print();</script>
    </body></html>
  `);
  w.document.close();
}

function ProductDrawer({ product, onClose, onChanged, canEditPrice }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [detail, setDetail] = useState(null);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState('edit');
  const [form, setForm] = useState(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [makes, setMakes] = useState([]);
  const [models, setModels] = useState([]);
  const [compatMakeId, setCompatMakeId] = useState('');
  const [compatModelId, setCompatModelId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get(`/products/${product.id}`).then((r) => { setDetail(r.data); setForm(r.data); });
    api.get(`/products/${product.id}/stock-history`).then((r) => setHistory(r.data));
    api.get('/products/meta/vehicle-makes').then((r) => setMakes(r.data));
  }, [product.id]);

  useEffect(() => {
    if (compatMakeId) api.get(`/products/meta/vehicle-models?make_id=${compatMakeId}`).then((r) => setModels(r.data));
    else setModels([]);
  }, [compatMakeId]);

  const saveEdit = async () => {
    setSaving(true);
    try {
      await api.put(`/products/${product.id}`, form);
      toast.success('Part updated.');
      onChanged();
      const r = await api.get(`/products/${product.id}`);
      setDetail(r.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update part');
    } finally {
      setSaving(false);
    }
  };

  const submitAdjust = async () => {
    if (!adjustQty) return;
    const qtyNum = Number(adjustQty);
    const ok = await confirm({
      title: 'Adjust stock?',
      message: `${qtyNum > 0 ? 'Add' : 'Remove'} ${Math.abs(qtyNum)} unit(s) ${qtyNum > 0 ? 'to' : 'from'} ${product.name}'s stock.${adjustNote ? ` Reason: ${adjustNote}` : ''}`,
      confirmLabel: 'Adjust Stock',
    });
    if (!ok) return;
    try {
      await api.post(`/products/${product.id}/adjust-stock`, { change_qty: qtyNum, note: adjustNote });
      toast.success('Stock adjusted.');
      setAdjustQty(''); setAdjustNote('');
      onChanged();
      const r = await api.get(`/products/${product.id}`);
      setDetail(r.data);
      const h = await api.get(`/products/${product.id}/stock-history`);
      setHistory(h.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to adjust stock');
    }
  };

  const addCompat = async () => {
    if (!compatModelId) return;
    try {
      await api.post(`/products/${product.id}/compatibility`, { model_id: compatModelId });
      toast.success('Vehicle compatibility added.');
      const r = await api.get(`/products/${product.id}`);
      setDetail(r.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add compatibility');
    }
  };

  const removeCompat = async (compatId) => {
    const ok = await confirm({ title: 'Remove this vehicle link?', tone: 'danger', confirmLabel: 'Remove' });
    if (!ok) return;
    try {
      await api.delete(`/products/compatibility/${compatId}`);
      toast.success('Removed.');
      const r = await api.get(`/products/${product.id}`);
      setDetail(r.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to remove');
    }
  };

  if (!detail || !form) return null;

  return (
    <div className="fixed inset-0 bg-ink/40 flex justify-end z-30" onClick={onClose}>
      <div className="w-full sm:w-[520px] bg-paper h-full overflow-y-auto p-4 sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start mb-4">
          <div>
            <h2 className="font-display font-700 text-xl">{detail.name}</h2>
            <div className="text-xs text-ink/40 font-mono">{detail.sku}</div>
          </div>
          <button onClick={onClose} className="text-ink/40 hover:text-ink text-xl leading-none">✕</button>
        </div>

        <div className="flex gap-1 mb-4 border-b border-line">
          {['edit', 'stock', 'compatibility'].map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-2 text-xs font-medium capitalize border-b-2 -mb-px ${tab === t ? 'border-rust text-rust' : 'border-transparent text-ink/50'}`}>
              {t}
            </button>
          ))}
          <button onClick={() => printBarcode(detail)} className="ml-auto text-xs text-ink/50 hover:text-rust px-2 py-2">Print Barcode</button>
        </div>

        {tab === 'edit' && (
          <div className="space-y-3">
            {['name', 'barcode', 'part_number', 'warehouse_location'].map((f) => (
              <div key={f}>
                <label className="block text-xs text-ink/50 mb-1 capitalize">{f.replace('_', ' ')}</label>
                <input value={form[f] || ''} onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-md text-sm bg-white" />
              </div>
            ))}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-ink/50 mb-1">Purchase Price</label>
                <input type="number" value={form.purchase_price} disabled={!canEditPrice}
                  onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono bg-white disabled:bg-line/30" />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">Selling Price</label>
                <input type="number" value={form.selling_price} disabled={!canEditPrice}
                  onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono bg-white disabled:bg-line/30" />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">Minimum Stock</label>
                <input type="number" value={form.minimum_stock} onChange={(e) => setForm({ ...form, minimum_stock: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono bg-white" />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">Warranty (days)</label>
                <input type="number" value={form.warranty_days || ''} onChange={(e) => setForm({ ...form, warranty_days: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono bg-white" />
              </div>
            </div>
            {!canEditPrice && <div className="text-xs text-ink/40">Only admins and managers can change pricing.</div>}
            <button onClick={saveEdit} disabled={saving} className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        )}

        {tab === 'stock' && (
          <div>
            <div className="bg-white border border-line rounded-lg p-3 mb-4">
              <div className="text-xs text-ink/50 mb-2">Current stock: <span className="font-mono font-semibold">{detail.current_stock}</span></div>
              <div className="flex gap-2">
                <input type="number" placeholder="+/- qty" value={adjustQty} onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-24 px-2 py-1.5 border border-line rounded text-sm font-mono" />
                <input placeholder="Reason" value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)}
                  className="flex-1 px-2 py-1.5 border border-line rounded text-sm" />
                <button onClick={submitAdjust} className="bg-sage text-white text-xs px-3 py-1.5 rounded">Adjust</button>
              </div>
            </div>
            <div className="text-xs font-medium text-ink/50 uppercase tracking-wide mb-2">Movement History</div>
            <div className="bg-white border border-line rounded-lg divide-y divide-line max-h-96 overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="px-3 py-2 flex justify-between text-xs">
                  <div>
                    <div className="capitalize font-medium">{h.movement_type}</div>
                    <div className="text-ink/40">{new Date(h.created_at).toLocaleString()} {h.note ? `· ${h.note}` : ''}</div>
                  </div>
                  <div className="text-right">
                    <div className={`font-mono ${Number(h.change_qty) < 0 ? 'text-rust' : 'text-sage'}`}>
                      {Number(h.change_qty) >= 0 ? '+' : ''}{h.change_qty}
                    </div>
                    <div className="text-ink/40 font-mono">bal {h.balance_after}</div>
                  </div>
                </div>
              ))}
              {history.length === 0 && <div className="px-3 py-6 text-center text-ink/30">No movements yet.</div>}
            </div>
          </div>
        )}

        {tab === 'compatibility' && (
          <div>
            <div className="bg-white border border-line rounded-lg p-3 mb-4 space-y-2">
              <div className="text-xs text-ink/50">Add vehicle compatibility (Make → Model)</div>
              <div className="flex gap-2">
                <select value={compatMakeId} onChange={(e) => setCompatMakeId(e.target.value)}
                  className="flex-1 px-2 py-1.5 border border-line rounded text-sm bg-white">
                  <option value="">Make…</option>
                  {makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <select value={compatModelId} onChange={(e) => setCompatModelId(e.target.value)}
                  className="flex-1 px-2 py-1.5 border border-line rounded text-sm bg-white">
                  <option value="">Model…</option>
                  {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <button onClick={addCompat} className="bg-sage text-white text-xs px-3 py-1.5 rounded">Add</button>
              </div>
            </div>
            <div className="bg-white border border-line rounded-lg divide-y divide-line">
              {(detail.compatibility || []).map((c) => (
                <div key={c.id} className="px-3 py-2 flex justify-between text-sm">
                  <span>{c.make_name} {c.model_name}</span>
                  <button onClick={() => removeCompat(c.id)} className="text-xs text-rust">Remove</button>
                </div>
              ))}
              {(!detail.compatibility || detail.compatibility.length === 0) && (
                <div className="px-3 py-6 text-center text-ink/30 text-sm">No vehicles linked yet.</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Products() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [selected, setSelected] = useState(null);
  const [newCategory, setNewCategory] = useState('');
  const [newBrand, setNewBrand] = useState('');

  const user = useAuthUser();
  const canEditPrice = hasRole(user, 'admin', 'manager');

  const load = () => {
    api.get(`/products${search ? `?search=${encodeURIComponent(search)}` : ''}`).then((r) => setProducts(r.data));
  };
  const loadMeta = () => {
    api.get('/products/meta/categories').then((r) => setCategories(r.data));
    api.get('/products/meta/brands').then((r) => setBrands(r.data));
  };

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => { loadMeta(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      await api.post('/products', { ...form, category_id: form.category_id || null, brand_id: form.brand_id || null });
      toast.success('Part added to inventory.');
      setForm(emptyForm);
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    await api.post('/products/meta/categories', { name: newCategory.trim() });
    setNewCategory(''); loadMeta();
  };
  const addBrand = async () => {
    if (!newBrand.trim()) return;
    await api.post('/products/meta/brands', { name: newBrand.trim() });
    setNewBrand(''); loadMeta();
  };

  return (
    <div className="p-4 md:p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="font-display font-700 text-2xl">Inventory</h1>
        <button
          onClick={() => setShowForm((s) => !s)}
          className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md"
        >
          {showForm ? 'Cancel' : '+ Add Part'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="bg-white border border-line rounded-xl p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {['sku', 'barcode', 'name', 'part_number', 'warehouse_location'].map((f) => (
            <div key={f}>
              <label className="block text-xs text-ink/50 mb-1 capitalize">{f.replace('_', ' ')}</label>
              <input
                value={form[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                required={f === 'sku' || f === 'name'}
                className="w-full px-3 py-2 border border-line rounded-md text-sm"
              />
            </div>
          ))}
          <div>
            <label className="block text-xs text-ink/50 mb-1">Category</label>
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm bg-white">
              <option value="">—</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="flex gap-1 mt-1">
              <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category"
                className="flex-1 px-2 py-1 border border-line rounded text-xs" />
              <button type="button" onClick={addCategory} className="text-xs text-rust">Add</button>
            </div>
          </div>
          <div>
            <label className="block text-xs text-ink/50 mb-1">Brand</label>
            <select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm bg-white">
              <option value="">—</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <div className="flex gap-1 mt-1">
              <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="New brand"
                className="flex-1 px-2 py-1 border border-line rounded text-xs" />
              <button type="button" onClick={addBrand} className="text-xs text-rust">Add</button>
            </div>
          </div>
          {['purchase_price', 'selling_price', 'wholesale_price', 'current_stock', 'minimum_stock', 'warranty_days'].map((f) => (
            <div key={f}>
              <label className="block text-xs text-ink/50 mb-1 capitalize">{f.replace('_', ' ')}</label>
              <input
                type="number" value={form[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono"
              />
            </div>
          ))}
          <div className="col-span-1 sm:col-span-2 lg:col-span-4 flex items-center gap-3 flex-wrap">
            <button disabled={saving} className="bg-ink text-white text-sm px-4 py-2 rounded-md">
              {saving ? 'Saving…' : 'Save Part'}
            </button>
            {error && <span className="text-sm text-rust">{error}</span>}
          </div>
        </form>
      )}

      <input
        value={search} onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name, SKU, barcode, part number…"
        className="w-full max-w-md mb-4 px-4 py-2.5 border border-line rounded-lg text-sm bg-white"
      />

      <div className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3 text-right">Purchase</th>
                        <th className="px-4 py-3 text-right">Selling</th>
                        <th className="px-4 py-3 text-right">Stock</th>
                        <th className="px-4 py-3">Location</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p) => (
                        <tr key={p.id} onClick={() => setSelected(p)} className="border-b border-line last:border-0 hover:bg-paper/50 cursor-pointer">
                          <td className="px-4 py-3 font-mono text-xs text-ink/50">{p.sku}</td>
                          <td className="px-4 py-3 font-medium">{p.name}</td>
                          <td className="px-4 py-3 text-ink/50 text-xs">{p.category_name || '—'}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(p.purchase_price).toLocaleString()}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(p.selling_price).toLocaleString()}</td>
                          <td className={`px-4 py-3 text-right font-mono ${p.current_stock <= p.minimum_stock ? 'text-rust font-semibold' : ''}`}>
                            {p.current_stock}
                          </td>
                          <td className="px-4 py-3 text-ink/50 text-xs">{p.warehouse_location || '—'}</td>
                        </tr>
                      ))}
                      {products.length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-ink/30">No parts found.</td></tr>
                      )}
                    </tbody>
                  </table>
        </div>
      </div>

      {selected && (
        <ProductDrawer
          product={selected}
          canEditPrice={canEditPrice}
          onClose={() => setSelected(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}
