import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Motorcycles from './pages/Motorcycles.jsx';
import Riders from './pages/Riders.jsx';
import Payments from './pages/Payments.jsx';
import Expenses from './pages/Expenses.jsx';
import Maintenance from './pages/Maintenance.jsx';
import Reports from './pages/Reports.jsx';

const NAV = [
  { key: 'dashboard', label: 'Dashboard', Page: Dashboard },
  { key: 'motorcycles', label: 'Motorcycles', Page: Motorcycles },
  { key: 'riders', label: 'Riders', Page: Riders },
  { key: 'payments', label: 'Payments', Page: Payments },
  { key: 'expenses', label: 'Expenses', Page: Expenses },
  { key: 'maintenance', label: 'Maintenance', Page: Maintenance },
  { key: 'reports', label: 'Reports', Page: Reports },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [view, setView] = useState('dashboard');

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setChecking(false));
  }, []);

  function signOut() {
    setToken(null);
    setUser(null);
    setView('dashboard');
  }

  if (checking) return <div className="center">Loading…</div>;
  if (!user) return <Login onSignedIn={setUser} />;

  const current = NAV.find((n) => n.key === view) || NAV[0];
  const Page = current.Page;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Fleet Manager</div>
        <nav>
          {NAV.map((n) => (
            <button
              key={n.key}
              className={n.key === view ? 'nav active' : 'nav'}
              onClick={() => setView(n.key)}
            >
              {n.label}
            </button>
          ))}
        </nav>
        <div className="who">
          <div>{user.name}</div>
          <button className="link" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <main className="content">
        <Page />
      </main>
    </div>
  );
}
