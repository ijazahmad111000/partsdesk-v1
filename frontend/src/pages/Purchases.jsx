import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function Purchases() {
  const toast = useToast();
  const confirm = useConfirm();
  const [purchases, setPurchases] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierResults, setSupplierResults] = useState([]);
  const [supplier, setSupplier] = useState(null);
  const [productSearch, setProductSearch] = useState('');
  const [productResults, setProductResults] = useState([]);
  const [items, setItems] = useState([]); // { product, qty, unit_cost }
  const [paidAmount, setPaidAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => api.get('/purchases').then((r) => setPurchases(r.data));
  useEffect(() => { load(); }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (supplierSearch.trim()) api.get(`/suppliers?search=${encodeURIComponent(supplierSearch)}`).then((r) => setSupplierResults(r.data));
      else setSupplierResults([]);
    }, 250);
    return () => clearTimeout(t);
  }, [supplierSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (productSearch.trim()) api.get(`/products?search=${encodeURIComponent(productSearch)}`).then((r) => setProductResults(r.data));
      else setProductResults([]);
    }, 250);
    return () => clearTimeout(t);
  }, [productSearch]);

  const addItem = (product) => {
    setItems((prev) => {
      if (prev.find((i) => i.product.id === product.id)) return prev;
      return [...prev, { product, qty: 1, unit_cost: Number(product.purchase_price) }];
    });
    setProductSearch(''); setProductResults([]);
  };

  const updateItem = (id, field, value) => {
    setItems((prev) => prev.map((i) => (i.product.id === id ? { ...i, [field]: value } : i)));
  };
  const removeItem = (id) => setItems((prev) => prev.filter((i) => i.product.id !== id));

  const total = items.reduce((sum, i) => sum + Number(i.qty) * Number(i.unit_cost), 0);
  const due = Math.max(0, total - Number(paidAmount || 0));

  const submit = async () => {
    if (!supplier) return toast.error('Select a supplier');
    if (items.length === 0) return toast.error('Add at least one item');

    const ok = await confirm({
      title: 'Save this purchase?',
      message: `Receive ${items.length} item(s) from ${supplier.name} for Rs ${total.toLocaleString()}. Stock will update immediately.`,
      confirmLabel: 'Save Purchase',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      await api.post('/purchases', {
        supplier_id: supplier.id,
        items: items.map((i) => ({ product_id: i.product.id, qty: Number(i.qty), unit_cost: Number(i.unit_cost) })),
        paid_amount: Number(paidAmount || 0),
      });
      toast.success('Purchase received and stock updated.');
      setSupplier(null); setItems([]); setPaidAmount(''); setShowForm(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save purchase');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 md:p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="font-display font-700 text-2xl">Purchases</h1>
        <button onClick={() => setShowForm((s) => !s)} className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md">
          {showForm ? 'Cancel' : '+ Receive Stock'}
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-line rounded-xl p-5 mb-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div>
            <label className="block text-xs text-ink/50 mb-1">Supplier</label>
            {supplier ? (
              <div className="flex justify-between items-center px-3 py-2 border border-line rounded-md text-sm">
                <span className="font-medium">{supplier.name}</span>
                <button onClick={() => setSupplier(null)} className="text-xs text-rust">change</button>
              </div>
            ) : (
              <div className="relative">
                <input value={supplierSearch} onChange={(e) => setSupplierSearch(e.target.value)}
                  placeholder="Search supplier…" className="w-full px-3 py-2 border border-line rounded-md text-sm" />
                {supplierResults.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full bg-white border border-line rounded-md shadow-lg max-h-56 overflow-y-auto">
                    {supplierResults.map((s) => (
                      <button key={s.id} onClick={() => { setSupplier(s); setSupplierSearch(''); setSupplierResults([]); }}
                        className="w-full text-left px-3 py-2 hover:bg-paper text-sm border-b border-line last:border-0">
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <label className="block text-xs text-ink/50 mb-1 mt-4">Add part</label>
            <div className="relative">
              <input value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search part…" className="w-full px-3 py-2 border border-line rounded-md text-sm" />
              {productResults.length > 0 && (
                <div className="absolute z-10 mt-1 w-full bg-white border border-line rounded-md shadow-lg max-h-56 overflow-y-auto">
                  {productResults.map((p) => (
                    <button key={p.id} onClick={() => addItem(p)}
                      className="w-full text-left px-3 py-2 hover:bg-paper text-sm border-b border-line last:border-0">
                      {p.name} <span className="text-xs text-ink/40 font-mono">{p.sku}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="block text-xs text-ink/50 mb-1 mt-4">Amount paid now</label>
            <input type="number" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" placeholder="0" />
            <div className="text-xs text-ink/40 mt-1">Supplier due after this: Rs {due.toLocaleString()}</div>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <div className="bg-paper rounded-lg border border-line overflow-hidden">
              <div className="overflow-x-auto scroll-touch">
                <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-left text-xs uppercase text-ink/40 border-b border-line">
                                    <th className="px-3 py-2">Part</th>
                                    <th className="px-3 py-2 w-24">Qty</th>
                                    <th className="px-3 py-2 w-28">Unit Cost</th>
                                    <th className="px-3 py-2 w-28 text-right">Total</th>
                                    <th className="w-8"></th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {items.map((i) => (
                                    <tr key={i.product.id} className="border-b border-line last:border-0 bg-white">
                                      <td className="px-3 py-2 font-medium">{i.product.name}</td>
                                      <td className="px-3 py-2">
                                        <input type="number" min="0" value={i.qty} onChange={(e) => updateItem(i.product.id, 'qty', e.target.value)}
                                          className="w-16 px-2 py-1 border border-line rounded font-mono" />
                                      </td>
                                      <td className="px-3 py-2">
                                        <input type="number" min="0" value={i.unit_cost} onChange={(e) => updateItem(i.product.id, 'unit_cost', e.target.value)}
                                          className="w-24 px-2 py-1 border border-line rounded font-mono" />
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono">Rs {(Number(i.qty) * Number(i.unit_cost)).toLocaleString()}</td>
                                      <td className="px-2 py-2 text-right">
                                        <button onClick={() => removeItem(i.product.id)} className="text-ink/30 hover:text-rust">✕</button>
                                      </td>
                                    </tr>
                                  ))}
                                  {items.length === 0 && (
                                    <tr><td colSpan={5} className="px-3 py-6 text-center text-ink/30 bg-white">Search and add parts above.</td></tr>
                                  )}
                                </tbody>
                              </table>
              </div>
            </div>
            <div className="flex justify-between items-center mt-4">
              <div className="text-lg font-semibold">Total: <span className="font-mono">Rs {total.toLocaleString()}</span></div>
              <button onClick={submit} disabled={submitting} className="bg-rust hover:bg-rustdark text-white font-medium px-6 py-2.5 rounded-md disabled:opacity-50">
                {submitting ? 'Saving…' : 'Save Purchase & Update Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                        <th className="px-4 py-3">Purchase #</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {purchases.map((p) => (
                        <tr key={p.id} className="border-b border-line last:border-0 hover:bg-paper/50">
                          <td className="px-4 py-3 font-mono text-xs">{p.purchase_no}</td>
                          <td className="px-4 py-3 text-xs text-ink/50">{new Date(p.purchase_date).toLocaleString()}</td>
                          <td className="px-4 py-3">{p.supplier_name}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(p.total).toLocaleString()}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(p.paid_amount).toLocaleString()}</td>
                          <td className="px-4 py-3 text-right font-mono text-rust">Rs {Number(p.due_amount).toLocaleString()}</td>
                        </tr>
                      ))}
                      {purchases.length === 0 && (
                        <tr><td colSpan={6} className="px-4 py-8 text-center text-ink/30">No purchases yet.</td></tr>
                      )}
                    </tbody>
                  </table>
        </div>
      </div>
    </div>
  );
}
