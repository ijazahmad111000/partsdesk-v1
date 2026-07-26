import { useEffect, useState } from 'react';
import api from '../api';
import { useAuthUser, hasRole } from '../auth.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

function SaleDrawer({ sale, onClose, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [detail, setDetail] = useState(null);
  const [returning, setReturning] = useState(false);
  const [returnQty, setReturnQty] = useState({});
  const [reason, setReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const user = useAuthUser();
  const canManage = hasRole(user, 'admin', 'manager');

  useEffect(() => { api.get(`/sales/${sale.id}`).then((r) => setDetail(r.data)); }, [sale.id]);

  const submitReturn = async () => {
    const items = Object.entries(returnQty)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([sale_item_id, qty]) => {
        const item = detail.items.find((i) => String(i.id) === sale_item_id);
        return { sale_item_id: Number(sale_item_id), product_id: item.product_id, qty: Number(qty) };
      });
    if (items.length === 0) return toast.error('Enter a quantity to return for at least one item');

    const ok = await confirm({
      title: 'Process this return?',
      message: `${items.length} item(s) will be returned to stock and the customer's balance adjusted.`,
      confirmLabel: 'Confirm Return',
    });
    if (!ok) return;

    try {
      await api.post(`/sales/${sale.id}/returns`, { items, reason });
      toast.success('Return processed.');
      setReturning(false); setReturnQty({}); setReason('');
      onChanged();
      const r = await api.get(`/sales/${sale.id}`);
      setDetail(r.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to process return');
    }
  };

  const voidSale = async () => {
    const ok = await confirm({
      title: 'Void this sale?',
      message: 'Stock and the customer\'s balance will be reversed. This cannot be undone.',
      confirmLabel: 'Void Sale',
      tone: 'danger',
    });
    if (!ok) return;
    setVoiding(true);
    try {
      await api.patch(`/sales/${sale.id}/void`, { reason: 'Voided from sales history' });
      toast.success('Sale voided.');
      onChanged();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to void sale');
    } finally {
      setVoiding(false);
    }
  };

  if (!detail) return null;

  return (
    <div className="fixed inset-0 bg-ink/40 flex justify-end z-30" onClick={onClose}>
      <div className="w-full sm:w-[520px] bg-paper h-full overflow-y-auto p-4 sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start mb-4">
          <div>
            <h2 className="font-display font-700 text-xl">{detail.invoice_no}</h2>
            <div className="text-xs text-ink/40">{new Date(detail.sale_date).toLocaleString()}</div>
            {detail.status === 'void' && <span className="inline-block mt-1 text-xs bg-rust/10 text-rust px-2 py-0.5 rounded-full">VOID</span>}
          </div>
          <button onClick={onClose} className="text-ink/40 hover:text-ink text-xl leading-none">✕</button>
        </div>

        <div className="bg-white border border-line rounded-lg p-4 mb-4 text-sm">
          <div className="flex justify-between mb-1"><span className="text-ink/50">Customer</span><span>{detail.customer_name || 'Walk-in'}</span></div>
          <div className="flex justify-between mb-1"><span className="text-ink/50">Total</span><span className="font-mono">Rs {Number(detail.total).toLocaleString()}</span></div>
          <div className="flex justify-between mb-1"><span className="text-ink/50">Paid</span><span className="font-mono">Rs {Number(detail.paid_amount).toLocaleString()}</span></div>
          <div className="flex justify-between"><span className="text-ink/50">Due</span><span className="font-mono text-rust">Rs {(Number(detail.total) - Number(detail.paid_amount)).toLocaleString()}</span></div>
        </div>

        <div className="bg-white border border-line rounded-lg overflow-hidden mb-4">
          <div className="overflow-x-auto scroll-touch">
            <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-ink/40 border-b border-line bg-paper">
                            <th className="px-3 py-2">Part</th>
                            <th className="px-3 py-2 text-right">Qty</th>
                            <th className="px-3 py-2 text-right">Price</th>
                            {returning && <th className="px-3 py-2 text-right w-20">Return</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {detail.items.map((i) => (
                            <tr key={i.id} className="border-b border-line last:border-0">
                              <td className="px-3 py-2">{i.product_name}</td>
                              <td className="px-3 py-2 text-right font-mono">{i.qty}</td>
                              <td className="px-3 py-2 text-right font-mono">{Number(i.unit_price).toLocaleString()}</td>
                              {returning && (
                                <td className="px-3 py-2 text-right">
                                  <input type="number" min="0" max={i.qty} value={returnQty[i.id] || ''}
                                    onChange={(e) => setReturnQty((r) => ({ ...r, [i.id]: e.target.value }))}
                                    className="w-16 px-1 py-1 border border-line rounded text-xs font-mono" />
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
          </div>
        </div>

        {detail.status !== 'void' && (
          <div className="space-y-3">
            {returning ? (
              <div className="bg-white border border-line rounded-lg p-3">
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Return reason"
                  className="w-full mb-2 px-2 py-1.5 border border-line rounded text-sm" />
                <div className="flex gap-2">
                  <button onClick={submitReturn} className="bg-sage text-white text-sm px-3 py-1.5 rounded">Confirm Return</button>
                  <button onClick={() => setReturning(false)} className="text-sm text-ink/50">Cancel</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setReturning(true)} className="bg-ink text-white text-sm px-4 py-2 rounded-md">
                Process Return
              </button>
            )}

            {canManage && (
              <button onClick={voidSale} disabled={voiding} className="block text-sm text-rust font-medium disabled:opacity-50">
                {voiding ? 'Voiding…' : 'Void this sale'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Sales() {
  const [sales, setSales] = useState([]);
  const [selected, setSelected] = useState(null);

  const load = () => api.get('/sales').then((r) => setSales(r.data));
  useEffect(() => { load(); }, []);

  const badge = (s) => {
    if (s.status === 'void') return 'bg-ink/10 text-ink/40';
    if (s.payment_type === 'cash') return 'bg-sage/10 text-sage';
    if (Number(s.total) - Number(s.paid_amount) > 0) return 'bg-rust/10 text-rust';
    return 'bg-ink/10 text-ink/60';
  };

  return (
    <div className="p-4 md:p-8">
      <h1 className="font-display font-700 text-2xl mb-6">Sales History</h1>
      <div className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                        <th className="px-4 py-3">Invoice</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Due</th>
                        <th className="px-4 py-3">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sales.map((s) => (
                        <tr key={s.id} onClick={() => setSelected(s)} className={`border-b border-line last:border-0 hover:bg-paper/50 cursor-pointer ${s.status === 'void' ? 'opacity-50' : ''}`}>
                          <td className="px-4 py-3 font-mono text-xs">{s.invoice_no}</td>
                          <td className="px-4 py-3 text-xs text-ink/50">{new Date(s.sale_date).toLocaleString()}</td>
                          <td className="px-4 py-3">{s.customer_name || 'Walk-in'}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(s.total).toLocaleString()}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {Number(s.paid_amount).toLocaleString()}</td>
                          <td className="px-4 py-3 text-right font-mono">Rs {(Number(s.total) - Number(s.paid_amount)).toLocaleString()}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize ${badge(s)}`}>{s.status === 'void' ? 'void' : s.payment_type}</span>
                          </td>
                        </tr>
                      ))}
                      {sales.length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-ink/30">No sales yet.</td></tr>
                      )}
                    </tbody>
                  </table>
        </div>
      </div>

      {selected && <SaleDrawer sale={selected} onClose={() => setSelected(null)} onChanged={load} />}
    </div>
  );
}
