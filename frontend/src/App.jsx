import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import POS from './pages/POS.jsx';
import Products from './pages/Products.jsx';
import Customers from './pages/Customers.jsx';
import Sales from './pages/Sales.jsx';
import Suppliers from './pages/Suppliers.jsx';
import Purchases from './pages/Purchases.jsx';
import Loans from './pages/Loans.jsx';
import Expenses from './pages/Expenses.jsx';
import CashRegister from './pages/CashRegister.jsx';
import Reports from './pages/Reports.jsx';
import Users from './pages/Users.jsx';
import SettingsPage from './pages/Settings.jsx';
import AuditLog from './pages/AuditLog.jsx';
import { useAuthUser, hasRole } from './auth.js';

function RequireAuth({ children }) {
  const token = localStorage.getItem('pos_token');
  if (!token) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

function RequireRole({ roles, children }) {
  const user = useAuthUser();
  if (!hasRole(user, ...roles)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<RequireAuth><Dashboard /></RequireAuth>} />
      <Route path="/pos" element={<RequireAuth><POS /></RequireAuth>} />
      <Route path="/products" element={<RequireAuth><Products /></RequireAuth>} />
      <Route path="/customers" element={<RequireAuth><Customers /></RequireAuth>} />
      <Route path="/sales" element={<RequireAuth><Sales /></RequireAuth>} />
      <Route path="/suppliers" element={<RequireAuth><Suppliers /></RequireAuth>} />
      <Route path="/purchases" element={<RequireAuth><Purchases /></RequireAuth>} />
      <Route path="/loans" element={<RequireAuth><Loans /></RequireAuth>} />
      <Route path="/expenses" element={<RequireAuth><Expenses /></RequireAuth>} />
      <Route path="/cash-register" element={<RequireAuth><CashRegister /></RequireAuth>} />
      <Route path="/reports" element={<RequireAuth><Reports /></RequireAuth>} />
      <Route path="/users" element={<RequireAuth><RequireRole roles={['admin']}><Users /></RequireRole></RequireAuth>} />
      <Route path="/settings" element={<RequireAuth><RequireRole roles={['admin']}><SettingsPage /></RequireRole></RequireAuth>} />
      <Route path="/audit-log" element={<RequireAuth><RequireRole roles={['admin', 'manager']}><AuditLog /></RequireRole></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
