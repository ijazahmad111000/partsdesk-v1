import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function Customers() {
  const toast = useToast();
  const confirm = useConfirm();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', credit_limit: '', opening_balance: '' });
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({ make: '', model: '', year: '', registration_no: '' });

  const load = () => api.get(`/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`).then((r) => setCustomers(r.data));
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [search]);

  const openCustomer = async (c) => {
    const { data } = await api.get(`/customers/${c.id}`);
    setSelected(data);
    const led = await api.get(`/customers/${c.id}/ledger`);
    setLedger(led.data);
  };

  const submitNew = async (e) => {
    e.preventDefault();
    try {
      await api.post('/customers', form);
      toast.success('Customer added.');
      setForm({ name: '', phone: '', credit_limit: '', opening_balance: '' });
      setShowForm(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save customer');
    }
  };

  const recordPayment = async () => {
    if (!payAmount || Number(payAmount) <= 0) return;
    const ok = await confirm({
      title: 'Record this payment?',
      message: `Apply Rs ${Number(payAmount).toLocaleString()} against ${selected.name}'s outstanding balance.`,
      confirmLabel: 'Record Payment',
    });
    if (!ok) return;
    setPaying(true);
    try {
      await api.post(`/customers/${selected.id}/payments`, { amount: Number(payAmount) });
      toast.success('Payment recorded.');
      setPayAmount('');
      await openCustomer(selected);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to record payment');
    } finally {
      setPaying(false);
    }
  };

  const addVehicle = async () => {
    if (!vehicleForm.make) return;
    try {
      await api.post(`/customers/${selected.id}/vehicles`, vehicleForm);
      toast.success('Vehicle added.');
      setVehicleForm({ make: '', model: '', year: '', registration_no: '' });
      openCustomer(selected);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add vehicle');
    }
  };

  return (
    <div className="p-4 md:p-8 grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
      <div className="col-span-1">
        <div className="flex justify-between items-center mb-4">
          <h1 className="font-display font-700 text-2xl">Customers</h1>
          <button onClick={() => setShowForm((s) => !s)} className="text-sm text-rust font-medium">
            {showForm ? 'Cancel' : '+ New'}
          </button>
        </div>

        {showForm && (
          <form onSubmit={submitNew} className="bg-white border border-line rounded-xl p-4 mb-4 space-y-2">
            <input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm" />
            <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm" />
            <input type="number" placeholder="Credit limit" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" />
            <input type="number" placeholder="Opening balance" value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: e.target.value })}
              className="w-full px-3 py-2 border border-line rounded-md text-sm font-mono" />
            <button className="w-full bg-ink text-white text-sm py-2 rounded-md">Save Customer</button>
          </form>
        )}

        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customers…"
          className="w-full mb-3 px-3 py-2 border border-line rounded-md text-sm bg-white" />

        <div className="bg-white border border-line rounded-xl divide-y divide-line max-h-[60vh] overflow-y-auto">
          {customers.map((c) => (
            <button key={c.id} onClick={() => openCustomer(c)} className={`w-full text-left px-4 py-3 hover:bg-paper ${selected?.id === c.id ? 'bg-paper' : ''}`}>
              <div className="flex justify-between">
                <span className="font-medium text-sm">{c.name}</span>
                {Number(c.current_balance) > 0 && (
                  <span className="text-xs font-mono text-rust">Rs {Number(c.current_balance).toLocaleString()}</span>
                )}
              </div>
              <div className="text-xs text-ink/40">{c.phone}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="col-span-2">
        {!selected ? (
          <div className="text-ink/30 text-sm mt-20 text-center">Select a customer to view their ledger.</div>
        ) : (
          <div>
            <div className="bg-white border border-line rounded-xl p-5 mb-4">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="font-display font-700 text-xl">{selected.name}</h2>
                  <div className="text-sm text-ink/50">{selected.phone}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-ink/40 uppercase">Current Due</div>
                  <div className="font-mono text-xl font-semibold text-rust">Rs {Number(selected.current_balance).toLocaleString()}</div>
                  {Number(selected.credit_limit) > 0 && (
                    <div className="text-xs text-ink/40 mt-0.5">Available: Rs {Number(selected.available_credit).toLocaleString()}</div>
                  )}
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <input
                  type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Record a payment"
                  className="flex-1 px-3 py-2 border border-line rounded-md text-sm font-mono"
                />
                <button onClick={recordPayment} disabled={paying} className="bg-sage text-white text-sm font-medium px-4 py-2 rounded-md disabled:opacity-50">
                  {paying ? 'Saving…' : 'Record Payment'}
                </button>
              </div>
            </div>

            <div className="bg-white border border-line rounded-xl p-5 mb-4">
              <div className="text-xs font-medium text-ink/50 uppercase tracking-wide mb-2">Vehicles</div>
              <div className="flex flex-wrap gap-2 mb-3">
                {(selected.vehicles || []).map((v) => (
                  <span key={v.id} className="text-xs bg-paper border border-line rounded-full px-3 py-1">
                    {v.make} {v.model} {v.year ? `(${v.year})` : ''} {v.registration_no ? `· ${v.registration_no}` : ''}
                  </span>
                ))}
                {(!selected.vehicles || selected.vehicles.length === 0) && <span className="text-xs text-ink/30">No vehicles on file.</span>}
              </div>
              <div className="flex gap-2">
                <input placeholder="Make" value={vehicleForm.make} onChange={(e) => setVehicleForm({ ...vehicleForm, make: e.target.value })}
                  className="w-24 px-2 py-1.5 border border-line rounded text-xs" />
                <input placeholder="Model" value={vehicleForm.model} onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
                  className="w-24 px-2 py-1.5 border border-line rounded text-xs" />
                <input placeholder="Year" value={vehicleForm.year} onChange={(e) => setVehicleForm({ ...vehicleForm, year: e.target.value })}
                  className="w-16 px-2 py-1.5 border border-line rounded text-xs" />
                <input placeholder="Reg. No" value={vehicleForm.registration_no} onChange={(e) => setVehicleForm({ ...vehicleForm, registration_no: e.target.value })}
                  className="flex-1 px-2 py-1.5 border border-line rounded text-xs" />
                <button onClick={addVehicle} className="bg-sage text-white text-xs px-3 py-1.5 rounded">Add</button>
              </div>
            </div>

            <div className="bg-white border border-line rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-line text-xs font-medium text-ink/50 uppercase tracking-wide bg-paper">
                Customer Ledger
              </div>
              <div className="overflow-x-auto scroll-touch">
                <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-left text-xs text-ink/40 border-b border-line">
                                    <th className="px-4 py-2">Date</th>
                                    <th className="px-4 py-2">Description</th>
                                    <th className="px-4 py-2 text-right">Debit</th>
                                    <th className="px-4 py-2 text-right">Credit</th>
                                    <th className="px-4 py-2 text-right">Balance</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {ledger.map((t) => (
                                    <tr key={t.id} className="border-b border-line last:border-0">
                                      <td className="px-4 py-2 text-xs text-ink/50">{new Date(t.txn_date).toLocaleDateString()}</td>
                                      <td className="px-4 py-2">{t.description}</td>
                                      <td className="px-4 py-2 text-right font-mono">{Number(t.debit) > 0 ? Number(t.debit).toLocaleString() : ''}</td>
                                      <td className="px-4 py-2 text-right font-mono text-sage">{Number(t.credit) > 0 ? Number(t.credit).toLocaleString() : ''}</td>
                                      <td className="px-4 py-2 text-right font-mono font-medium">{Number(t.balance_after).toLocaleString()}</td>
                                    </tr>
                                  ))}
                                  {ledger.length === 0 && (
                                    <tr><td colSpan={5} className="px-4 py-6 text-center text-ink/30">No transactions yet.</td></tr>
                                  )}
                                </tbody>
                              </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
