import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function CashRegister() {
  const toast = useToast();
  const confirm = useConfirm();
  const [current, setCurrent] = useState(undefined); // undefined = loading, null = none open
  const [history, setHistory] = useState([]);
  const [openingCash, setOpeningCash] = useState('');
  const [actualCash, setActualCash] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await api.get('/cash-registers/current');
    setCurrent(data);
    const hist = await api.get('/cash-registers');
    setHistory(hist.data);
  };
  useEffect(() => { load(); }, []);

  const openRegister = async () => {
    const ok = await confirm({
      title: 'Open the cash register?',
      message: `Start today's till with Rs ${Number(openingCash || 0).toLocaleString()} opening cash.`,
      confirmLabel: 'Open Register',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.post('/cash-registers/open', { opening_cash: Number(openingCash || 0) });
      toast.success('Register opened.');
      setOpeningCash('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to open register');
    } finally {
      setBusy(false);
    }
  };

  const closeRegister = async () => {
    if (actualCash === '') return toast.error('Enter the counted cash amount');
    const ok = await confirm({
      title: 'Close the cash register?',
      message: 'This finalizes today\'s till and records any difference against the expected cash. This cannot be undone.',
      confirmLabel: 'Close Register',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.post(`/cash-registers/${current.id}/close`, { actual_cash: Number(actualCash) });
      toast.success('Register closed.');
      setActualCash('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to close register');
    } finally {
      setBusy(false);
    }
  };

  const fmt = (n) => `Rs ${Number(n || 0).toLocaleString()}`;

  return (
    <div className="p-4 md:p-8 max-w-3xl">
      <h1 className="font-display font-700 text-2xl mb-6">Cash Register</h1>

      {current === undefined ? (
        <div className="text-ink/40 text-sm">Loading…</div>
      ) : current === null ? (
        <div className="bg-white border border-line rounded-xl p-6">
          <div className="text-sm text-ink/60 mb-3">No register is currently open. Open one to start tracking today's cash in/out.</div>
          <div className="flex gap-2">
            <input type="number" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)}
              placeholder="Opening cash amount" className="flex-1 px-3 py-2 border border-line rounded-md text-sm font-mono" />
            <button onClick={openRegister} disabled={busy} className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md disabled:opacity-50">
              {busy ? 'Opening…' : 'Open Register'}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-line rounded-xl p-6 mb-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
            <div>
              <div className="text-xs text-ink/40 uppercase">Opening Cash</div>
              <div className="font-mono text-lg font-semibold">{fmt(current.opening_cash)}</div>
            </div>
            <div>
              <div className="text-xs text-ink/40 uppercase">Opened By</div>
              <div className="text-sm mt-1">{current.opened_by_name}</div>
            </div>
            <div>
              <div className="text-xs text-ink/40 uppercase">Expected Cash Now</div>
              <div className="font-mono text-lg font-semibold text-sage">{fmt(current.expected_cash_now)}</div>
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <div className="text-xs font-medium text-ink/50 uppercase tracking-wide mb-2">Close Register</div>
            <div className="flex gap-2">
              <input type="number" value={actualCash} onChange={(e) => setActualCash(e.target.value)}
                placeholder="Actual counted cash" className="flex-1 px-3 py-2 border border-line rounded-md text-sm font-mono" />
              <button onClick={closeRegister} disabled={busy} className="bg-ink text-white text-sm font-medium px-4 py-2 rounded-md disabled:opacity-50">
                {busy ? 'Closing…' : 'Close Register'}
              </button>
            </div>
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <div className="text-xs font-medium text-ink/50 uppercase tracking-wide mb-2">Today's Cash Movements</div>
            <div className="max-h-64 overflow-y-auto">
              <div className="overflow-x-auto scroll-touch">
                <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-left text-xs text-ink/40 border-b border-line">
                                    <th className="py-1.5">Type</th>
                                    <th className="py-1.5">Note</th>
                                    <th className="py-1.5 text-right">Amount</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {current.transactions?.map((t) => (
                                    <tr key={t.id} className="border-b border-line last:border-0">
                                      <td className="py-1.5 capitalize">{t.txn_type.replace('_', ' ')}</td>
                                      <td className="py-1.5 text-ink/50 text-xs">{t.note || '—'}</td>
                                      <td className={`py-1.5 text-right font-mono ${Number(t.amount) < 0 ? 'text-rust' : 'text-sage'}`}>
                                        {Number(t.amount) >= 0 ? '+' : ''}{Number(t.amount).toLocaleString()}
                                      </td>
                                    </tr>
                                  ))}
                                  {(!current.transactions || current.transactions.length === 0) && (
                                    <tr><td colSpan={3} className="py-4 text-center text-ink/30">No cash movements yet today.</td></tr>
                                  )}
                                </tbody>
                              </table>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-line text-xs font-medium text-ink/50 uppercase tracking-wide bg-paper">
          Register History
        </div>
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-ink/40 border-b border-line">
                        <th className="px-4 py-2">Opened</th>
                        <th className="px-4 py-2">Closed</th>
                        <th className="px-4 py-2 text-right">Opening</th>
                        <th className="px-4 py-2 text-right">Expected</th>
                        <th className="px-4 py-2 text-right">Actual</th>
                        <th className="px-4 py-2 text-right">Difference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((h) => (
                        <tr key={h.id} className="border-b border-line last:border-0">
                          <td className="px-4 py-2 text-xs">{new Date(h.opened_at).toLocaleString()}</td>
                          <td className="px-4 py-2 text-xs">{h.closed_at ? new Date(h.closed_at).toLocaleString() : '—'}</td>
                          <td className="px-4 py-2 text-right font-mono">{fmt(h.opening_cash)}</td>
                          <td className="px-4 py-2 text-right font-mono">{h.expected_cash != null ? fmt(h.expected_cash) : '—'}</td>
                          <td className="px-4 py-2 text-right font-mono">{h.actual_cash != null ? fmt(h.actual_cash) : '—'}</td>
                          <td className={`px-4 py-2 text-right font-mono ${Number(h.difference) < 0 ? 'text-rust' : Number(h.difference) > 0 ? 'text-sage' : ''}`}>
                            {h.difference != null ? fmt(h.difference) : '—'}
                          </td>
                        </tr>
                      ))}
                      {history.length === 0 && (
                        <tr><td colSpan={6} className="px-4 py-6 text-center text-ink/30">No history yet.</td></tr>
                      )}
                    </tbody>
                  </table>
        </div>
      </div>
    </div>
  );
}
