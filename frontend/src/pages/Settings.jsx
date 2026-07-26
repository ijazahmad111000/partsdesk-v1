import { useEffect, useState } from 'react';
import api from '../api';
import { useToast } from '../components/Toast.jsx';

export default function Settings() {
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => { api.get('/settings').then((r) => setSettings(r.data)); }, []);

  const update = (key, value) => setSettings((s) => ({ ...s, [key]: value }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setSaved(false);
    try {
      await api.put('/settings', settings);
      toast.success('Settings saved.');
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) return <div className="p-8 text-ink/40 text-sm">Loading…</div>;

  const fields = [
    { key: 'shop_name', label: 'Shop Name' },
    { key: 'shop_phone', label: 'Shop Phone' },
    { key: 'shop_address', label: 'Shop Address' },
    { key: 'currency', label: 'Currency Symbol' },
    { key: 'tax_percent', label: 'Tax %', type: 'number' },
    { key: 'invoice_prefix', label: 'Invoice Prefix' },
  ];

  return (
    <div className="p-4 md:p-8 max-w-xl">
      <h1 className="font-display font-700 text-2xl mb-6">Settings</h1>
      <form onSubmit={save} className="bg-white border border-line rounded-xl p-6 space-y-4">
        {fields.map((f) => (
          <div key={f.key}>
            <label className="block text-xs text-ink/50 mb-1">{f.label}</label>
            <input
              type={f.type || 'text'}
              value={settings[f.key] || ''}
              onChange={(e) => update(f.key, e.target.value)}
              className="w-full px-3 py-2 border border-line rounded-md text-sm"
            />
          </div>
        ))}
        <div className="flex items-center gap-3 pt-2">
          <button disabled={saving} className="bg-rust hover:bg-rustdark text-white text-sm font-medium px-4 py-2 rounded-md disabled:opacity-50">
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
          {saved && <span className="text-sm text-sage">Saved.</span>}
        </div>
      </form>
    </div>
  );
}
