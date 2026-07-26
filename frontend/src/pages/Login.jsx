import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { email, password });
      localStorage.setItem('pos_token', data.token);
      localStorage.setItem('pos_user', JSON.stringify(data.user));
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="font-display font-700 text-3xl text-white tracking-tight">PartsDesk</div>
          <div className="text-white/40 text-sm mt-1">Spare Parts Shop POS</div>
        </div>
        <form onSubmit={submit} className="bg-paper rounded-xl p-6 shadow-2xl">
          <label className="block text-xs font-medium text-ink/60 mb-1">Email</label>
          <input
            type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            className="w-full mb-4 px-3 py-2 rounded-md border border-line bg-white focus:outline-none focus:ring-2 focus:ring-rust"
            placeholder="you@shop.com"
          />
          <label className="block text-xs font-medium text-ink/60 mb-1">Password</label>
          <input
            type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
            className="w-full mb-4 px-3 py-2 rounded-md border border-line bg-white focus:outline-none focus:ring-2 focus:ring-rust"
            placeholder="••••••••"
          />
          {error && <div className="text-sm text-rust mb-3">{error}</div>}
          <button
            type="submit" disabled={loading}
            className="w-full bg-rust hover:bg-rustdark transition-colors text-white font-medium py-2.5 rounded-md disabled:opacity-60"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
