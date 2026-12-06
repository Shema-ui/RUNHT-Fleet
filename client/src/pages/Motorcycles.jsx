import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

const BLANK = {
  registration_no: '', make: '', model: '', year: '', colour: '', chassis_no: '', engine_no: '',
  purchase_price: '', purchase_date: '', insurance_expiry: '', inspection_expiry: '', notes: '',
};

export default function Motorcycles() {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(BLANK);
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState(null); // { motorcycle, assignments }
  const [riders, setRiders] = useState([]);
  const [assignRider, setAssignRider] = useState('');
  const [startDate, setStartDate] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    return api(`/motorcycles?${params}`)
      .then((d) => setItems(d.motorcycles))
      .catch((e) => setError(e.message));
  }, [q, status]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api('/riders?status=active').then((d) => setRiders(d.riders)).catch(() => {});
  }, []);

  async function open(id) {
    setError('');
    try {
      setSelected(await api(`/motorcycles/${id}`));
    } catch (e) {
      setError(e.message);
    }
  }

  async function reloadAll(id) {
    await load();
    const riderList = await api('/riders?status=active');
    setRiders(riderList.riders);
    if (id) await open(id);
  }

  async function create(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const d = await api('/motorcycles', { method: 'POST', body: form });
      setForm(BLANK);
      setShowForm(false);
      setMessage('Motorcycle registered.');
      await reloadAll(d.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function assign(e) {
    e.preventDefault();
    const id = selected.motorcycle.id;
    setError('');
    setMessage('');
    try {
      await api(`/motorcycles/${id}/assign`, {
        method: 'POST',
        body: { rider_id: Number(assignRider), start_date: startDate || undefined },
      });
      setAssignRider('');
      setStartDate('');
      setMessage('Motorcycle assigned. Weekly charges now apply to this rider.');
      await reloadAll(id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function unassign() {
    if (!window.confirm('Unassign this motorcycle? The rider stops being charged after the end date. The history is kept.')) return;
    const id = selected.motorcycle.id;
    setError('');
    try {
      await api(`/motorcycles/${id}/unassign`, { method: 'POST', body: {} });
      setMessage('Motorcycle unassigned.');
      await reloadAll(id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function changeStatus(next) {
    if (!window.confirm(`Set this motorcycle to ${next}?`)) return;
    const id = selected.motorcycle.id;
    setError('');
    try {
      await api(`/motorcycles/${id}`, { method: 'PUT', body: { status: next } });
      setMessage('Status updated.');
      await reloadAll(id);
    } catch (err) {
      setError(err.message);
    }
  }

  const m = selected?.motorcycle;

  return (
    <div>
      <div className="toolbar">
        <h2>Motorcycles</h2>
        <button className="primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Close' : 'Register motorcycle'}
        </button>
      </div>

      {message && <div className="notice">{message}</div>}
      {error && <div className="error">{error}</div>}

      {showForm && (
        <form className="card grid-form" onSubmit={create}>
          {[
            ['registration_no', 'Registration number *', true],
            ['make', 'Make *', true],
            ['model', 'Model *', true],
            ['year', 'Year'],
            ['colour', 'Colour'],
            ['chassis_no', 'Chassis number'],
            ['engine_no', 'Engine number'],
            ['purchase_price', 'Purchase price (RWF)'],
            ['purchase_date', 'Purchase date', false, 'date'],
            ['insurance_expiry', 'Insurance expiry', false, 'date'],
            ['inspection_expiry', 'Inspection expiry', false, 'date'],
          ].map(([key, label, required, type]) => (
            <label key={key}>
              {label}
              <input
                type={type || 'text'}
                required={Boolean(required)}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </label>
          ))}
          <label className="span-2">
            Notes
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <button className="primary">Save motorcycle</button>
        </form>
      )}

      <div className="card">
        <div className="filters">
          <input placeholder="Search registration, make, model or rider" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="available">Available</option>
            <option value="assigned">Assigned</option>
            <option value="maintenance">Under maintenance</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <table>
          <thead>
            <tr><th>Registration</th><th>Make / model</th><th>Status</th><th>Rider</th><th>Insurance</th><th>Inspection</th></tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => open(r.id)}>
                <td>{r.registration_no}</td>
                <td>{r.make} {r.model}{r.year ? ` (${r.year})` : ''}</td>
                <td><span className={`pill ${r.status}`}>{r.status}</span></td>
                <td>{r.rider_name || '—'}</td>
                <td>{r.insurance_expiry || '—'}</td>
                <td>{r.inspection_expiry || '—'}</td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan="6" className="muted">No motorcycles match.</td></tr>}
          </tbody>
        </table>
      </div>

      {m && (
        <section className="card">
          <div className="toolbar">
            <h3>{m.registration_no} · {m.make} {m.model}</h3>
            <button className="link" onClick={() => setSelected(null)}>Close details</button>
          </div>
          <div className="details">
            <div><span className="muted">Status</span><br /><span className={`pill ${m.status}`}>{m.status}</span></div>
            <div><span className="muted">Colour</span><br />{m.colour || '—'}</div>
            <div><span className="muted">Chassis</span><br />{m.chassis_no || '—'}</div>
            <div><span className="muted">Engine</span><br />{m.engine_no || '—'}</div>
            <div><span className="muted">Purchase price</span><br />{m.purchase_price ? `RWF ${Number(m.purchase_price).toLocaleString('en-US')}` : '—'}</div>
            <div><span className="muted">Insurance expiry</span><br />{m.insurance_expiry || '—'}</div>
            <div><span className="muted">Inspection expiry</span><br />{m.inspection_expiry || '—'}</div>
          </div>

          <div className="actions">
            {m.status === 'assigned' ? (
              <button className="danger" onClick={unassign}>Unassign rider</button>
            ) : (
              <>
                <form className="inline" onSubmit={assign}>
                  <select required value={assignRider} onChange={(e) => setAssignRider(e.target.value)}>
                    <option value="">Choose an active rider</option>
                    {riders.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
                  </select>
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} title="Start date (default: today)" />
                  <button className="primary" disabled={m.status === 'maintenance' || m.status === 'inactive'}>Assign</button>
                </form>
                <div className="inline">
                  {['available', 'maintenance', 'inactive'].filter((s) => s !== m.status).map((s) => (
                    <button key={s} onClick={() => changeStatus(s)}>Set {s}</button>
                  ))}
                </div>
              </>
            )}
          </div>

          <h4>Assignment history</h4>
          <table>
            <thead><tr><th>Rider</th><th>From</th><th>To</th><th className="r">Weekly rate</th></tr></thead>
            <tbody>
              {selected.assignments.map((a) => (
                <tr key={a.id}>
                  <td>{a.full_name}</td>
                  <td>{a.start_date}</td>
                  <td>{a.end_date || 'current'}</td>
                  <td className="r">RWF {Number(a.weekly_rate).toLocaleString('en-US')}</td>
                </tr>
              ))}
              {selected.assignments.length === 0 && <tr><td colSpan="4" className="muted">Never assigned.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
