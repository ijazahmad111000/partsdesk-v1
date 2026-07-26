import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function Users() {
  const toast = useToast();
  const confirm = useConfirm();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'cashier' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = () => api.get('/users').then((r) => setUsers(r.data));
  useEffect(() => {
    load();
    api.get('/users/roles').then((r) => setRoles(r.data));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      await api.post('/users', form);
      toast.success('Staff account created.');
      setForm({ name: '', email: '', password: '', role: 'cashier' });
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create user');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u) => {
    const ok = await confirm({
      title: u.is_active ? 'Disable this account?' : 'Enable this account?',
      message: u.is_active
        ? `${u.name} will no longer be able to log in.`
        : `${u.name} will be able to log in again.`,
      confirmLabel: u.is_active ? 'Disable' : 'Enable',
      tone: u.is_active ? 'danger' : 'default',
    });
    if (!ok) return;
    try {
      await api.put(`/users/${u.id}`, { is_active: !u.is_active });
      toast.success(u.is_active ? 'Account disabled.' : 'Account enabled.');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update account');
    }
  };

  const changeRole = async (u, role) => {
    const ok = await confirm({
      title: 'Change this staff member\'s role?',
      message: `${u.name}'s role will change from ${u.role} to ${role}, changing what they can access.`,
      confirmLabel: 'Change Role',
    });
    if (!ok) return load(); // re-render so the <select> snaps back to the unchanged role
    try {
      await api.put(`/users/${u.id}`, { role });
      toast.success('Role updated.');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update role');
      load();
    }
  };

  return (
    <div className="p-4 md:p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="font-display font-700 text-2xl">Staff & Roles</h1>
        <button onClick={() => setShowForm((s) => !s)} className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md">
          {showForm ? 'Cancel' : '+ Add Staff'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="bg-white border border-line rounded-xl p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="px-3 py-2 border border-line rounded-md text-sm" />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="px-3 py-2 border border-line rounded-md text-sm" />
          <input required type="password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="px-3 py-2 border border-line rounded-md text-sm" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="px-3 py-2 border border-line rounded-md text-sm bg-white">
            {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
          </select>
          <div className="col-span-1 sm:col-span-2 lg:col-span-4 flex items-center gap-3 flex-wrap">
            <button disabled={saving} className="bg-ink text-white text-sm px-4 py-2 rounded-md disabled:opacity-50">
              {saving ? 'Saving…' : 'Create Account'}
            </button>
            {error && <span className="text-sm text-rust">{error}</span>}
          </div>
        </form>
      )}

      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.id} className="border-b border-line last:border-0">
                          <td className="px-4 py-3 font-medium">{u.name}</td>
                          <td className="px-4 py-3 text-ink/60">{u.email}</td>
                          <td className="px-4 py-3">
                            <select value={u.role} onChange={(e) => changeRole(u, e.target.value)}
                              className="px-2 py-1 border border-line rounded text-xs bg-white capitalize">
                              {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs px-2 py-1 rounded-full font-medium ${u.is_active ? 'bg-sage/10 text-sage' : 'bg-rust/10 text-rust'}`}>
                              {u.is_active ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button onClick={() => toggleActive(u)} className="text-xs text-rust font-medium">
                              {u.is_active ? 'Disable' : 'Enable'}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {users.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-ink/30">No staff accounts yet.</td></tr>}
                    </tbody>
                  </table>
        </div>
      </div>
    </div>
  );
}
