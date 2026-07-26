import { useEffect, useState } from 'react';
import api from '../api';

export default function AuditLog() {
  const [logs, setLogs] = useState([]);

  useEffect(() => { api.get('/audit-logs').then((r) => setLogs(r.data)); }, []);

  return (
    <div className="p-4 md:p-8">
      <h1 className="font-display font-700 text-2xl mb-6">Audit Log</h1>
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-ink/40 border-b border-line bg-paper">
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">User</th>
                        <th className="px-4 py-3">Action</th>
                        <th className="px-4 py-3">Old Value</th>
                        <th className="px-4 py-3">New Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((l) => (
                        <tr key={l.id} className="border-b border-line last:border-0">
                          <td className="px-4 py-2 text-xs text-ink/50">{new Date(l.created_at).toLocaleString()}</td>
                          <td className="px-4 py-2">{l.user_name || '—'}</td>
                          <td className="px-4 py-2 font-mono text-xs">{l.action}</td>
                          <td className="px-4 py-2 text-xs text-ink/50 max-w-xs truncate">{l.old_value ? JSON.stringify(l.old_value) : '—'}</td>
                          <td className="px-4 py-2 text-xs text-ink/50 max-w-xs truncate">{l.new_value ? JSON.stringify(l.new_value) : '—'}</td>
                        </tr>
                      ))}
                      {logs.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-ink/30">No audit entries yet.</td></tr>}
                    </tbody>
                  </table>
        </div>
      </div>
    </div>
  );
}
