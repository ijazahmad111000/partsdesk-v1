import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function Loans() {
  const toast = useToast();
  const confirm = useConfirm();
  const [loans, setLoans] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [form, setForm] = useState({ principal: '', interest_amount: '', duration_months: '' });
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState(null);
  const [payAmounts, setPayAmounts] = useState({});

  const load = () => api.get('/loans').then((r) => setLoans(r.data));
  useEffect(() => { load(); }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (customerSearch.trim()) api.get(`/customers?search=${encodeURIComponent(customerSearch)}`).then((r) => setCustomerResults(r.data));
      else setCustomerResults([]);
    }, 250);
    return () => clearTimeout(t);
  }, [customerSearch]);

  const openLoan = async (l) => {
    const { data } = await api.get(`/loans/${l.id}`);
    setSelected(data);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!customer) return toast.error('Select a customer');

    const ok = await confirm({
      title: 'Create and disburse this loan?',
      message: `Disburse Rs ${Number(form.principal || 0).toLocaleString()} principal (+ Rs ${Number(form.interest_amount || 0).toLocaleString()} interest) to ${customer.name}, repayable over ${form.duration_months || 0} month(s).`,
      confirmLabel: 'Create Loan',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      await api.post('/loans', {
        customer_id: customer.id,
        principal: Number(form.principal),
        interest_amount: Number(form.interest_amount || 0),
        duration_months: Number(form.duration_months),
      });
      toast.success('Loan created and disbursed.');
      setCustomer(null); setForm({ principal: '', interest_amount: '', duration_months: '' }); setShowForm(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create loan');
    } finally {
      setSubmitting(false);
    }
  };

  const payInstallment = async (installmentId) => {
    const amount = Number(payAmounts[installmentId] || 0);
    if (amount <= 0) return;
    const ok = await confirm({
      title: 'Record this installment payment?',
      message: `Apply Rs ${amount.toLocaleString()} to this installment.`,
      confirmLabel: 'Record Payment',
    });
    if (!ok) return;
    try {
      await api.post(`/loans/${selected.id}/installments/${installmentId}/pay`, { amount });
      toast.success('Installment payment recorded.');
      setPayAmounts((p) => ({ ...p, [installmentId]: '' }));
      openLoan(selected);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to record payment');
    }
  };

  const statusBadge = (s) => ({
    paid: 'bg-sage/10 text-sage', partial: 'bg-ink/10 text-ink/60',
    pending: 'bg-paper text-ink/50 border border-line', overdue: 'bg-rust/10 text-rust',
  }[s] || 'bg-paper text-ink/50');

  const installmentStatus = (i) => {
    if (i.status === 'paid') return 'paid';
    if (new Date(i.due_date) < new Date()) return 'overdue';
    return i.status;
  };

  return (
    <div className="p-4 md:p-8 grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
      <div className="col-span-1">
        <div className="flex justify-between items-center mb-4">
          <h1 className="font-display font-700 text-2xl">Loans</h1>
          <button onClick={() => setShowForm((s) => !s)} className="text-sm text-rust font-medium">
            {showForm ? 'Cancel' : '+ New'}
          </button>
        </div>

        {showForm && (
          <form onSubmit={submit} className="bg-white border border-line rounded-xl p-4 mb-4 space-y-2">
            {customer ? (
              <div className="flex justify-between items-center px-3 py-2 border border-line rounded-md text-sm">
                <span className="font-medium">{customer.name}</span>
                <button type="button" onClick={() => setCustomer(null)} className="text-xs text-rust">change</button>
              </div>
            ) : (
              <div className="relative">
                <input value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customer…" className="w-full px-3 py-2 border border-line rounded-md text-sm" />
                {customerResults.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full bg-white border border-line rounded-md shadow-lg max-h-56 overflow-y-auto">
                    {customerResults.map((c) => (
                      <button key={c.id} type="button" onClick={() => { setCustomer(c); setCustomerSearch(''); setCustomerResults([]); }}
                        className="w-full text-left px-3 py-2 hover:bg-paper text-sm border-b border-line last:border-0">
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <input required type="number" placeholder="Principal" value={form.principal}
              onChange={(e) => setForm({ ...form, principal: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" />
            <input type="number" placeholder="Interest amount" value={form.interest_amount}
              onChange={(e) => setForm({ ...form, interest_amount: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" />
            <input required type="number" placeholder="Duration (months)" value={form.duration_months}
              onChange={(e) => setForm({ ...form, duration_months: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" />
            <button disabled={submitting} className="w-full bg-ink text-white text-sm py-2 rounded-md disabled:opacity-50">
              {submitting ? 'Saving…' : 'Create Loan'}
            </button>
          </form>
        )}

        <div className="bg-white border border-line rounded-xl divide-y divide-line max-h-[65vh] overflow-y-auto">
          {loans.map((l) => (
            <button key={l.id} onClick={() => openLoan(l)} className={`w-full text-left px-4 py-3 hover:bg-paper ${selected?.id === l.id ? 'bg-paper' : ''}`}>
              <div className="flex justify-between">
                <span className="font-medium text-sm">{l.loan_no}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${l.status === 'closed' ? 'bg-sage/10 text-sage' : 'bg-ink/10 text-ink/60'}`}>{l.status}</span>
              </div>
              <div className="text-xs text-ink/40">{l.customer_name} · Rs {Number(l.total_payable).toLocaleString()}</div>
            </button>
          ))}
          {loans.length === 0 && <div className="px-4 py-6 text-center text-ink/30 text-sm">No loans yet.</div>}
        </div>
      </div>

      <div className="col-span-2">
        {!selected ? (
          <div className="text-ink/30 text-sm mt-20 text-center">Select a loan to view its installment schedule.</div>
        ) : (
          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="p-5 border-b border-line flex justify-between">
              <div>
                <h2 className="font-display font-700 text-xl">{selected.loan_no}</h2>
                <div className="text-sm text-ink/50">{selected.customer_name}</div>
              </div>
              <div className="text-right text-sm">
                <div>Principal: <span className="font-mono">Rs {Number(selected.principal).toLocaleString()}</span></div>
                <div>Interest: <span className="font-mono">Rs {Number(selected.interest_amount).toLocaleString()}</span></div>
                <div className="font-semibold">Total: <span className="font-mono">Rs {Number(selected.total_payable).toLocaleString()}</span></div>
              </div>
            </div>
            <div className="overflow-x-auto scroll-touch">
              <table className="w-full text-sm">
                            <thead>
                              <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                                <th className="px-4 py-2">#</th>
                                <th className="px-4 py-2">Due Date</th>
                                <th className="px-4 py-2 text-right">Amount Due</th>
                                <th className="px-4 py-2 text-right">Paid</th>
                                <th className="px-4 py-2">Status</th>
                                <th className="px-4 py-2">Pay</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selected.installments.map((i) => (
                                <tr key={i.id} className="border-b border-line last:border-0">
                                  <td className="px-4 py-2">{i.installment_no}</td>
                                  <td className="px-4 py-2 text-xs">{new Date(i.due_date).toLocaleDateString()}</td>
                                  <td className="px-4 py-2 text-right font-mono">Rs {Number(i.amount_due).toLocaleString()}</td>
                                  <td className="px-4 py-2 text-right font-mono">Rs {Number(i.amount_paid).toLocaleString()}</td>
                                  <td className="px-4 py-2">
                                    <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${statusBadge(installmentStatus(i))}`}>{installmentStatus(i)}</span>
                                  </td>
                                  <td className="px-4 py-2">
                                    {i.status !== 'paid' && (
                                      <div className="flex gap-1">
                                        <input type="number" value={payAmounts[i.id] || ''} placeholder="Amt"
                                          onChange={(e) => setPayAmounts((p) => ({ ...p, [i.id]: e.target.value }))}
                                          className="w-20 px-2 py-1 border border-line rounded font-mono text-xs" />
                                        <button onClick={() => payInstallment(i.id)} className="bg-sage text-white text-xs px-2 py-1 rounded">Pay</button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
