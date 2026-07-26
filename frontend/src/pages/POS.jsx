import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function POS() {
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [cart, setCart] = useState([]); // { product, qty, unit_price }
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [paymentType, setPaymentType] = useState('cash');
  const [paidAmount, setPaidAmount] = useState('');
  const [discount, setDiscount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [lastInvoice, setLastInvoice] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim()) api.get(`/products?search=${encodeURIComponent(search)}`).then((r) => setResults(r.data));
      else setResults([]);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (customerSearch.trim()) api.get(`/customers?search=${encodeURIComponent(customerSearch)}`).then((r) => setCustomerResults(r.data));
      else setCustomerResults([]);
    }, 250);
    return () => clearTimeout(t);
  }, [customerSearch]);

  const addToCart = (product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) => (c.product.id === product.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { product, qty: 1, unit_price: Number(product.selling_price) }];
    });
    setSearch('');
    setResults([]);
  };

  const updateQty = (id, qty) => {
    setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, qty: Math.max(0, qty) } : c)).filter((c) => c.qty > 0));
  };

  const updatePrice = (id, price) => {
    setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, unit_price: price } : c)));
  };

  const removeItem = (id) => setCart((prev) => prev.filter((c) => c.product.id !== id));

  const subtotal = cart.reduce((sum, c) => sum + c.qty * c.unit_price, 0);
  const total = Math.max(0, subtotal - Number(discount || 0));
  const paid = paymentType === 'cash' ? total : Number(paidAmount || 0);
  const creditDue = Math.max(0, total - paid);

  const resetSale = () => {
    setCart([]); setCustomer(null); setCustomerSearch(''); setPaidAmount(''); setDiscount(0); setPaymentType('cash');
  };

  const submitSale = async () => {
    if (cart.length === 0) return toast.error('Cart is empty');

    const ok = await confirm({
      title: 'Complete this sale?',
      message: paymentType === 'cash'
        ? `Charge Rs ${total.toLocaleString()} in cash.`
        : `Total Rs ${total.toLocaleString()} — Rs ${paid.toLocaleString()} paid now, Rs ${creditDue.toLocaleString()} added to ${customer ? customer.name + "'s" : "the customer's"} credit.`,
      confirmLabel: 'Complete Sale',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const { data } = await api.post('/sales', {
        customer_id: customer?.id || null,
        items: cart.map((c) => ({ product_id: c.product.id, qty: c.qty, unit_price: c.unit_price })),
        discount: Number(discount || 0),
        paid_amount: paid,
        payment_type: paymentType,
      });
      setLastInvoice(data);
      toast.success(`Sale completed — Invoice ${data.invoice_no}`);
      resetSale();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Sale failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 md:p-8 grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6 lg:h-screen">
      {/* Left: search + results */}
      <div className="lg:col-span-2 flex flex-col">
        <h1 className="font-display font-700 text-2xl mb-4">Point of Sale</h1>

        <div className="relative mb-4">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              // Barcode scanners type the code then send Enter — auto-add on an exact match
              // so the cashier never has to click through the results.
              const exact = results.find((p) => p.barcode === search || p.sku === search);
              if (exact) addToCart(exact);
              else if (results.length === 1) addToCart(results[0]);
            }}
            placeholder="Search part name, SKU, or barcode…"
            className="w-full px-4 py-3 rounded-lg border border-line bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rust"
          />
          {results.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white border border-line rounded-lg shadow-lg max-h-80 overflow-y-auto">
              {results.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  className="w-full flex justify-between items-center px-4 py-2.5 hover:bg-paper text-left text-sm border-b border-line last:border-0"
                >
                  <div>
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-ink/40 font-mono">{p.sku}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono">Rs {Number(p.selling_price).toLocaleString()}</div>
                    <div className={`text-xs ${p.current_stock <= p.minimum_stock ? 'text-rust' : 'text-ink/40'}`}>
                      stock: {p.current_stock}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-line flex-1 overflow-y-auto">
          {cart.length === 0 ? (
            <div className="p-8 text-center text-ink/30 text-sm">Cart is empty — search a part above to add it.</div>
          ) : (
            <div className="overflow-x-auto scroll-touch">
              <table className="w-full text-sm">
                            <thead>
                              <tr className="text-left text-xs uppercase text-ink/40 border-b border-line">
                                <th className="px-4 py-3">Part</th>
                                <th className="px-4 py-3 w-24">Qty</th>
                                <th className="px-4 py-3 w-28">Price</th>
                                <th className="px-4 py-3 w-28 text-right">Total</th>
                                <th className="w-10"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {cart.map((c) => (
                                <tr key={c.product.id} className="border-b border-line last:border-0">
                                  <td className="px-4 py-3 font-medium">{c.product.name}</td>
                                  <td className="px-4 py-3">
                                    <input
                                      type="number" min="0" value={c.qty}
                                      onChange={(e) => updateQty(c.product.id, Number(e.target.value))}
                                      className="w-16 px-2 py-1 border border-line rounded font-mono"
                                    />
                                  </td>
                                  <td className="px-4 py-3">
                                    <input
                                      type="number" min="0" value={c.unit_price}
                                      onChange={(e) => updatePrice(c.product.id, Number(e.target.value))}
                                      className="w-20 px-2 py-1 border border-line rounded font-mono"
                                    />
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono">Rs {(c.qty * c.unit_price).toLocaleString()}</td>
                                  <td className="px-2 py-3 text-right">
                                    <button onClick={() => removeItem(c.product.id)} className="text-ink/30 hover:text-rust">✕</button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
            </div>
          )}
        </div>
      </div>

      {/* Right: customer + payment */}
      <div className="flex flex-col gap-4">
        <div className="bg-white rounded-xl border border-line p-4">
          <div className="text-xs font-medium text-ink/50 uppercase tracking-wide mb-2">Customer</div>
          {customer ? (
            <div className="flex justify-between items-center">
              <div>
                <div className="font-medium text-sm">{customer.name}</div>
                <div className="text-xs text-ink/40">{customer.phone}</div>
              </div>
              <button onClick={() => setCustomer(null)} className="text-xs text-rust">change</button>
            </div>
          ) : (
            <div className="relative">
              <input
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Walk-in (search to attach)"
                className="w-full px-3 py-2 rounded-md border border-line text-sm focus:outline-none focus:ring-2 focus:ring-rust"
              />
              {customerResults.length > 0 && (
                <div className="absolute z-10 mt-1 w-full bg-white border border-line rounded-md shadow-lg max-h-56 overflow-y-auto">
                  {customerResults.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => { setCustomer(c); setCustomerSearch(''); setCustomerResults([]); }}
                      className="w-full text-left px-3 py-2 hover:bg-paper text-sm border-b border-line last:border-0"
                    >
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-ink/40">{c.phone} · due Rs {Number(c.current_balance).toLocaleString()}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-line p-4 flex-1">
          <div className="text-xs font-medium text-ink/50 uppercase tracking-wide mb-3">Payment</div>

          <div className="flex justify-between text-sm mb-2">
            <span className="text-ink/50">Subtotal</span>
            <span className="font-mono">Rs {subtotal.toLocaleString()}</span>
          </div>
          <div className="flex justify-between text-sm mb-3 items-center">
            <span className="text-ink/50">Discount</span>
            <input
              type="number" min="0" value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              className="w-24 px-2 py-1 border border-line rounded font-mono text-right"
            />
          </div>
          <div className="flex justify-between text-base font-semibold border-t border-line pt-3 mb-4">
            <span>Total</span>
            <span className="font-mono">Rs {total.toLocaleString()}</span>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-3">
            {['cash', 'credit', 'partial'].map((t) => (
              <button
                key={t}
                onClick={() => setPaymentType(t)}
                className={`py-2 rounded-md text-xs font-medium uppercase tracking-wide border ${
                  paymentType === t ? 'bg-rust text-white border-rust' : 'border-line text-ink/60 hover:border-rust'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {paymentType !== 'cash' && (
            <div className="mb-3">
              <label className="block text-xs text-ink/50 mb-1">Amount paid now</label>
              <input
                type="number" min="0" value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 border border-line rounded-md font-mono"
              />
              <div className="text-xs text-rust mt-1">Credit due: Rs {creditDue.toLocaleString()}</div>
            </div>
          )}

          <button
            onClick={submitSale}
            disabled={submitting || cart.length === 0}
            className="w-full bg-rust hover:bg-rustdark text-white font-medium py-3 rounded-md disabled:opacity-50"
          >
            {submitting ? 'Processing…' : 'Complete Sale'}
          </button>

          {lastInvoice && (
            <button
              onClick={() => window.print()}
              className="w-full mt-2 border border-line text-ink/70 font-medium py-2 rounded-md hover:border-rust"
            >
              Print last invoice ({lastInvoice.invoice_no})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
