import { useEffect, useState } from 'react';
import { api, money, METHOD_LABELS } from '../api.js';

export default function Dashboard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/dashboard').then(setD).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error">{error}</div>;
  if (!d) return <div>Loading…</div>;

  const cards = [
    {
      label: 'Motorcycles',
      value: d.motorcycles.total,
      sub: `${d.motorcycles.assigned} assigned · ${d.motorcycles.available} available · ${d.motorcycles.maintenance} in maintenance`,
    },
    { label: 'Active riders', value: d.riders.active, sub: `${d.riders.total} registered` },
    { label: 'Expected per week', value: money(d.expectedWeekly), sub: `${d.motorcycles.assigned} active assignments` },
    { label: 'Collected this week', value: money(d.collectedThisWeek), sub: 'Payments dated Monday to Sunday' },
    { label: 'Outstanding', value: money(d.outstanding), sub: 'Unpaid balances across riders' },
    { label: 'Overdue', value: money(d.overdue), sub: 'Unpaid past their due date' },
    {
      label: 'Net this month',
      value: money(d.netMonth),
      sub: `Revenue ${money(d.revenueMonth)} − expenses ${money(d.expensesMonth)}`,
    },
  ];

  return (
    <div>
      <h2>Dashboard <span className="muted">as of {d.asOf}</span></h2>

      <div className="cards">
        {cards.map((c) => (
          <div className="card stat" key={c.label}>
            <div className="muted">{c.label}</div>
            <div className="value">{c.value}</div>
            <div className="sub">{c.sub}</div>
          </div>
        ))}
      </div>

      <div className="two-col">
        <section className="card">
          <h3>Maintenance and document alerts</h3>
          {d.alerts.length === 0 ? (
            <p className="muted">Nothing due in the next 30 days.</p>
          ) : (
            <ul className="list">
              {d.alerts.map((a, i) => (
                <li key={i}>
                  <strong>{a.label}</strong> · {a.item} · {String(a.due).slice(0, 10) < d.asOf ? 'expired' : 'expires'} {String(a.due).slice(0, 10)}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h3>Recent payments</h3>
          {d.recentPayments.length === 0 ? (
            <p className="muted">No payments recorded yet.</p>
          ) : (
            <table>
              <thead><tr><th>Date</th><th>Rider</th><th>Method</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {d.recentPayments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.paid_on}</td>
                    <td>{p.full_name}</td>
                    <td>{METHOD_LABELS[p.method] || p.method}</td>
                    <td className="r">{money(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="card">
        <h3>Fleet activity</h3>
        {d.activity.length === 0 ? (
          <p className="muted">No assignments yet.</p>
        ) : (
          <ul className="list">
            {d.activity.map((a) => (
              <li key={a.id}>
                <strong>{a.registration_no}</strong> → {a.full_name} from {a.start_date}
                {a.end_date ? `, ended ${a.end_date}` : ' (current)'}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
