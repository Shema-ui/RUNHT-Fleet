import { useEffect, useState } from 'react';
import { api, money } from '../api.js';

const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);
const CATEGORY_LABELS = {
  fuel: 'Fuel', repair: 'Repairs', servicing: 'Servicing', spare_parts: 'Spare parts',
  insurance: 'Insurance', gps_subscription: 'GPS subscription', other: 'Other',
};

export default function Reports() {
  const [month, setMonth] = useState(thisMonth());
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    api(`/reports/monthly?month=${month}`).then(setReport).catch((e) => setError(e.message));
  }, [month]);

  async function downloadCsv() {
    setError('');
    try {
      const text = await api(`/reports/monthly?month=${month}&format=csv`, { raw: true });
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `fleet-report-${month}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <h2>Monthly report</h2>
        <div className="inline">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button onClick={downloadCsv}>Download CSV (Excel)</button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {!report && !error && <div>Loading…</div>}

      {report && (
        <>
          <p className="muted">Period {report.start} to {report.end}. PDF export is not built yet.</p>
          <div className="cards">
            <div className="card stat"><div className="muted">Cash received</div><div className="value">{money(report.revenue)}</div></div>
            <div className="card stat"><div className="muted">Expenses</div><div className="value">{money(report.expenses_total)}</div></div>
            <div className="card stat"><div className="muted">Maintenance</div><div className="value">{money(report.maintenance_total)}</div></div>
            <div className="card stat">
              <div className="muted">Net</div>
              <div className={`value ${report.net < 0 ? 'owed' : ''}`}>{money(report.net)}</div>
            </div>
          </div>

          <div className="two-col">
            <section className="card">
              <h3>Expenses by category</h3>
              {report.expenses_by_category.length === 0 ? (
                <p className="muted">No expenses this month.</p>
              ) : (
                <table>
                  <tbody>
                    {report.expenses_by_category.map((c) => (
                      <tr key={c.category}><td>{CATEGORY_LABELS[c.category] || c.category}</td><td className="r">{money(c.amount)}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <section className="card">
              <h3>Per motorcycle</h3>
              <table>
                <thead><tr><th>Motorcycle</th><th className="r">Charged</th><th className="r">Collected</th><th className="r">Costs</th><th className="r">Net</th></tr></thead>
                <tbody>
                  {report.motorcycles.map((m) => (
                    <tr key={m.registration_no}>
                      <td>{m.registration_no}</td>
                      <td className="r">{money(m.charged)}</td>
                      <td className="r">{money(m.collected)}</td>
                      <td className="r">{money(m.expenses + m.maintenance)}</td>
                      <td className={`r ${m.net < 0 ? 'owed' : ''}`}>{money(m.net)}</td>
                    </tr>
                  ))}
                  {report.motorcycles.length === 0 && <tr><td colSpan="5" className="muted">No motorcycles yet.</td></tr>}
                </tbody>
              </table>
              <p className="muted">Collected = payments applied to this motorcycle's charges for weeks starting this month.</p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
