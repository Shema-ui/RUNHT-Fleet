import { useCallback, useEffect, useState } from 'react';
import { api, money } from '../api.js';

const CATEGORIES = [
  ['fuel', 'Fuel'],
  ['repair', 'Repairs'],
  ['servicing', 'Servicing'],
  ['spare_parts', 'Spare parts'],
  ['insurance', 'Insurance'],
  ['gps_subscription', 'GPS subscription'],
  ['other', 'Other'],
];
const todayLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in the browser's time zone
const thisMonth = () => todayLocal().slice(0, 7);
const BLANK = { expense_date: '', category: 'fuel', amount: '', description: '', motorcycle_id: '' };

function monthBounds(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
}

export default function Expenses() {
  const [month, setMonth] = useState(thisMonth());
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [motorcycles, setMotorcycles] = useState([]);
  const [form, setForm] = useState({ ...BLANK, expense_date: todayLocal() });
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const { from, to } = monthBounds(month);
    return api(`/expenses?from=${from}&to=${to}`)
      .then((d) => {
        setRows(d.expenses);
        setTotal(d.total);
      })
      .catch((e) => setError(e.message));
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api('/motorcycles').then((d) => setMotorcycles(d.motorcycles)).catch(() => {});
  }, []);

  function startEdit(r) {
    setEditingId(r.id);
    setForm({
      expense_date: r.expense_date,
      category: r.category,
      amount: r.amount,
      description: r.description,
      motorcycle_id: r.motorcycle_id || '',
    });
    setMessage('');
  }

  function reset() {
    setEditingId(null);
    setForm({ ...BLANK, expense_date: todayLocal() });
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    // An empty motorcycle is sent as '' so that a correction can clear it.
    const body = { ...form, amount: Number(form.amount), motorcycle_id: form.motorcycle_id || '' };
    try {
      if (editingId) {
        await api(`/expenses/${editingId}`, { method: 'PUT', body });
        setMessage('Expense corrected. The change is recorded in the audit log.');
      } else {
        await api('/expenses', { method: 'POST', body });
        setMessage('Expense saved.');
      }
      reset();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <h2>Expenses</h2>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      {message && <div className="notice">{message}</div>}
      {error && <div className="error">{error}</div>}

      <form className="card grid-form" onSubmit={save}>
        <h3 className="span-2">{editingId ? `Correct expense #${editingId}` : 'Record an expense'}</h3>
        <label>
          Date *
          <input type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
        </label>
        <label>
          Category *
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>
          Amount (RWF) *
          <input type="number" min="1" step="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </label>
        <label>
          Motorcycle (optional)
          <select value={form.motorcycle_id} onChange={(e) => setForm({ ...form, motorcycle_id: e.target.value })}>
            <option value="">None / general</option>
            {motorcycles.map((m) => <option key={m.id} value={m.id}>{m.registration_no}</option>)}
          </select>
        </label>
        <label className="span-2">
          Description *
          <input required maxLength={255} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
        <div className="actions span-2">
          <button className="primary">{editingId ? 'Save correction' : 'Save expense'}</button>
          {editingId && <button type="button" onClick={reset}>Cancel</button>}
        </div>
      </form>

      <div className="card">
        <div className="toolbar">
          <strong>Total for {month}: {money(total)}</strong>
        </div>
        <table>
          <thead>
            <tr><th>Date</th><th>Category</th><th>Description</th><th>Motorcycle</th><th className="r">Amount</th><th>Recorded by</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.expense_date}</td>
                <td>{CATEGORIES.find(([v]) => v === r.category)?.[1] || r.category}</td>
                <td>{r.description}</td>
                <td>{r.registration_no || '—'}</td>
                <td className="r">{money(r.amount)}</td>
                <td>{r.recorded_by}</td>
                <td><button className="link" onClick={() => startEdit(r)}>Correct</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan="7" className="muted">No expenses this month.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
