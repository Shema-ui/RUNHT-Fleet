import { useEffect, useState } from 'react';
import { api, money, METHOD_LABELS } from '../api.js';

const METHODS = [
  { value: 'mtn_momo', label: 'MTN Mobile Money' },
  { value: 'airtel_money', label: 'Airtel Money' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank transfer' },
];

export default function Payments() {
  const [riders, setRiders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [riderId, setRiderId] = useState('');
  const [open, setOpen] = useState(null); // { open: [...], balance }
  const [form, setForm] = useState({ amount: '', paid_on: '', method: 'mtn_momo', reference: '', notes: '' });
  const [weekDate, setWeekDate] = useState('');
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function loadPayments() {
    return api('/payments').then((d) => setPayments(d.payments)).catch((e) => setError(e.message));
  }

  function loadRiderSummary(id) {
    if (!id) return setOpen(null);
    return api(`/payments/open/${id}`).then(setOpen).catch((e) => setError(e.message));
  }

  function loadReport(date) {
    const qs = date ? `?week_start=${date}` : '';
    return api(`/payments/weekly${qs}`).then(setReport).catch((e) => setError(e.message));
  }

  useEffect(() => {
    api('/riders').then((d) => setRiders(d.riders)).catch((e) => setError(e.message));
    loadPayments();
    loadReport('');
  }, []);

  useEffect(() => {
    loadRiderSummary(riderId);
  }, [riderId]);

  async function record(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const body = { ...form, rider_id: Number(riderId), amount: Number(form.amount) };
      if (!body.paid_on) delete body.paid_on;
      const d = await api('/payments', { method: 'POST', body });
      setMessage(
        `Payment recorded. ${money(d.applied)} applied to unpaid weeks. Balance now: ${
          d.balance > 0 ? `${money(d.balance)} owed` : d.balance < 0 ? `${money(-d.balance)} credit` : 'clear'
        }.`
      );
      setForm({ amount: '', paid_on: '', method: form.method, reference: '', notes: '' });
      await Promise.all([loadPayments(), loadRiderSummary(riderId), loadReport(weekDate)]);
    } catch (err) {
      setError(err.message);
    }
  }

  async function receipt(id) {
    setError('');
    // Open the window first so the browser does not block it as a pop-up.
    const w = window.open('', '_blank');
    try {
      const html = await api(`/payments/${id}/receipt`, { raw: true });
      w.document.write(html);
      w.document.close();
    } catch (err) {
      if (w) w.close();
      setError(err.message);
    }
  }

  const needsRef = ['mtn_momo', 'airtel_money', 'bank'].includes(form.method);

  return (
    <div>
      <h2>Payments</h2>
      {message && <div className="notice">{message}</div>}
      {error && <div className="error">{error}</div>}

      <div className="two-col">
        <form className="card grid-form" onSubmit={record}>
          <h3 className="span-2">Record a payment</h3>
          <label className="span-2">
            Rider
            <select required value={riderId} onChange={(e) => setRiderId(e.target.value)}>
              <option value="">Choose a rider</option>
              {riders.map((r) => <option key={r.id} value={r.id}>{r.full_name} ({r.status})</option>)}
            </select>
          </label>
          {open && (
            <div className="span-2 hint">
              {open.balance > 0
                ? <>Owed: <strong>{money(open.balance)}</strong> across {open.open.length} unpaid week(s).</>
                : open.balance < 0
                  ? <>Credit on account: <strong>{money(-open.balance)}</strong>.</>
                  : 'No balance owed.'}
            </div>
          )}
          <label>
            Amount (RWF) *
            <input type="number" min="1" step="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <label>
            Date received
            <input type="date" value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} />
          </label>
          <label>
            Method *
            <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          <label>
            Transaction reference {needsRef ? '*' : ''}
            <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </label>
          <label className="span-2">
            Notes
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <button className="primary span-2" disabled={!riderId}>Save payment</button>
        </form>

        <section className="card">
          <div className="toolbar">
            <h3>Weekly collections</h3>
            <input type="date" value={weekDate} onChange={(e) => { setWeekDate(e.target.value); loadReport(e.target.value); }} title="Any date in the week (default: this week)" />
          </div>
          {report && (
            <>
              <p className="muted">
                Week {report.week_start} to {report.week_end}. Received in the week: <strong>{money(report.received_in_week)}</strong>
              </p>
              <div className="details">
                <div><span className="muted">Expected</span><br />{money(report.totals.expected)}</div>
                <div><span className="muted">Paid against this week</span><br />{money(report.totals.paid)}</div>
                <div><span className="muted">Outstanding</span><br />{money(report.totals.outstanding)}</div>
              </div>
              <table>
                <thead><tr><th>Rider</th><th>Due</th><th className="r">Expected</th><th className="r">Paid</th><th>Status</th></tr></thead>
                <tbody>
                  {report.lines.map((l) => (
                    <tr key={l.obligation_id}>
                      <td>{l.rider}</td>
                      <td>{l.due_date}</td>
                      <td className="r">{money(l.expected)}</td>
                      <td className="r">{money(l.paid)}</td>
                      <td><span className={`pill ${l.status}`}>{l.status}</span></td>
                    </tr>
                  ))}
                  {report.lines.length === 0 && <tr><td colSpan="5" className="muted">No charges for this week.</td></tr>}
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>

      <section className="card">
        <h3>Recent payments</h3>
        <table>
          <thead><tr><th>Date</th><th>Rider</th><th>Method</th><th>Reference</th><th className="r">Amount</th><th>Recorded by</th><th></th></tr></thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{p.paid_on}</td>
                <td>{p.full_name}</td>
                <td>{METHOD_LABELS[p.method] || p.method}</td>
                <td>{p.reference || '—'}</td>
                <td className="r">{money(p.amount)}</td>
                <td>{p.recorded_by}</td>
                <td><button className="link" onClick={() => receipt(p.id)}>Receipt</button></td>
              </tr>
            ))}
            {payments.length === 0 && <tr><td colSpan="7" className="muted">No payments recorded yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
