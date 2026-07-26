import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import api from '../api';
import { hasRole } from '../auth.js';

const allLinks = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/pos', label: 'POS' },
  { to: '/products', label: 'Inventory' },
  { to: '/customers', label: 'Customers' },
  { to: '/sales', label: 'Sales' },
  { to: '/purchases', label: 'Purchases' },
  { to: '/suppliers', label: 'Suppliers' },
  { to: '/loans', label: 'Loans' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/cash-register', label: 'Cash Register' },
  { to: '/reports', label: 'Reports' },
  { to: '/users', label: 'Staff & Roles', roles: ['admin'] },
  { to: '/settings', label: 'Settings', roles: ['admin'] },
  { to: '/audit-log', label: 'Audit Log', roles: ['admin', 'manager'] },
];

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ count: 0, notifications: [] });

  useEffect(() => {
    const load = () => api.get('/notifications').then((r) => setData(r.data)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  const dot = (sev) => ({ critical: 'bg-rust', warning: 'bg-amber-500', info: 'bg-sage' }[sev] || 'bg-ink/40');

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative text-white/70 hover:text-white transition-colors p-1"
      >
        <span className="text-lg">🔔</span>
        {data.count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 bg-rust text-white text-[10px] leading-none rounded-full w-4 h-4 flex items-center justify-center">
            {data.count > 9 ? '9+' : data.count}
          </span>
        )}
      </button>
      {open && (
        <>
          {/* tap-away catcher */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white border border-line rounded-lg shadow-xl z-20 max-h-96 overflow-y-auto text-ink">
            <div className="px-3 py-2 border-b border-line text-xs font-medium text-ink/50 uppercase tracking-wide">Notifications</div>
            {data.notifications.length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-ink/30">All clear.</div>
            ) : (
              data.notifications.map((n, i) => (
                <div key={i} className="px-3 py-2.5 border-b border-line last:border-0 flex items-start gap-2 text-sm">
                  <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${dot(n.severity)}`} />
                  <span>{n.message}</span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

function NavLinks({ links, onNavigate }) {
  return (
    <nav className="flex-1 py-4 overflow-y-auto">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `block mx-3 mb-1 px-3 py-2.5 sm:py-2 rounded-md text-sm font-medium transition-colors ${
              isActive ? 'bg-rust text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}

export default function Layout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const user = JSON.parse(localStorage.getItem('pos_user') || 'null');
  const links = allLinks.filter((l) => !l.roles || hasRole(user, ...l.roles));

  // Close the mobile drawer whenever the route changes.
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  // Prevent background scroll while the mobile drawer is open.
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  const logout = () => {
    localStorage.removeItem('pos_token');
    localStorage.removeItem('pos_user');
    navigate('/login');
  };

  const SidebarContent = ({ onNavigate }) => (
    <>
      <div className="px-5 py-6 border-b border-white/10 flex items-center justify-between">
        <div>
          <div className="font-display font-700 text-lg tracking-tight">PartsDesk</div>
          <div className="text-xs text-white/40 mt-0.5">Spare Parts POS</div>
        </div>
        <NotificationsBell />
      </div>
      <NavLinks links={links} onNavigate={onNavigate} />
      <div className="px-5 py-4 border-t border-white/10 text-xs">
        <div className="text-white/80 font-medium">{user?.name}</div>
        <div className="text-white/40 capitalize mb-3">{user?.role}</div>
        <button onClick={logout} className="text-rust hover:text-white transition-colors">
          Log out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-56 shrink-0 bg-ink text-paper flex-col">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <div className="md:hidden sticky top-0 z-30 bg-ink text-paper flex items-center justify-between px-4 py-3 shadow-sm">
        <button
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="p-1.5 -ml-1.5 text-white/80 hover:text-white"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <div className="font-display font-700 text-base tracking-tight">PartsDesk</div>
        <NotificationsBell />
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setMenuOpen(false)} />
          <div
            className="relative w-72 max-w-[80vw] h-full bg-ink text-paper flex flex-col"
            style={{ animation: 'drawer-in 0.2s ease-out' }}
          >
            <button
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="absolute top-4 right-4 text-white/60 hover:text-white text-xl leading-none"
            >
              ✕
            </button>
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <main className="flex-1 bg-paper min-h-screen overflow-y-auto">{children}</main>
    </div>
  );
}
