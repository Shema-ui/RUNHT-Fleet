import { useCallback, useEffect, useState } from 'react';
import { api, money, METHOD_LABELS } from '../api.js';

const BLANK = {
  full_name: '', phone: '', national_id: '', address: '', licence_no: '', licence_expiry: '',
  emergency_name: '', emergency_phone: '', notes: '',
};

export default function Riders() {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(BLANK);
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    return api(`/riders?${params}`)
      .then((d) => setItems(d.riders))
      .catch((e) => setError(e.message));
  }, [q, status]);

  useEffect(() => {
    load();
  }, [load]);

  async function open(id, reveal = false) {
    setError('');
    try {
      setDetail(await api(`/riders/${id}${reveal ? '?reveal=1' : ''}`));
      setEditing(false);
    } catch (e) {
      setError(e.message);
    }
  }

  async function create(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const d = await api('/riders', { method: 'POST', body: form });
      setForm(BLANK);
      setShowForm(false);
      setMessage('Rider registered.');
      await load();
      await open(d.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    const id = detail.rider.id;
    setError('');
    try {
      // Only send the editable fields. The national ID is sent only if it was changed.
      const { national_id, ...rest } = editForm;
      const body = national_id && !String(national_id).startsWith('•') ? { ...rest, national_id } : rest;
      await api(`/riders/${id}`, { method: 'PUT', body });
      setMessage('Rider details saved.');
      await load();
      await open(id);
    } catch (err) {
      setError(err.message);
    }
  }

  const [editForm, setEditForm] = useState({});
  function startEdit() {
    const r = detail.rider;
    setEditForm({
      full_name: r.full_name, phone: r.phone, national_id: '', address: r.address || '',
      licence_no: r.licence_no || '', licence_expiry: r.licence_expiry || '',
      emergency_name: r.emergency_name || '', emergency_phone: r.emergency_phone || '', notes: r.notes || '',
    });
    setEditing(true);
  }

  async function changeStatus(next) {
    const verb = next === 'active' ? 'activate' : next === 'suspended' ? 'suspend' : 'deactivate';
    if (!window.confirm(`${verb[0].toUpperCase()}${verb.slice(1)} this rider? Payment history is kept.`)) return;
    const id = detail.rider.id;
    setError('');
    try {
      await api(`/riders/${id}/status`, { method: 'POST', body: { status: next } });
      setMessage(`Rider ${next}.`);
      await load();
      await open(id);
    } catch (err) {
      setError(err.message);
    }
  }

  const r = detail?.rider;

  return (
    <div>
      <div className="toolbar">
        <h2>Riders</h2>
        <button className="primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Close' : 'Register rider'}
        </button>
      </div>

      {message && <div className="notice">{message}</div>}
      {error && <div className="error">{error}</div>}

      {showForm && (
        <form className="card grid-form" onSubmit={create}>
          {[
            ['full_name', 'Full name *', true],
            ['phone', 'Phone number *', true],
            ['national_id', 'National ID'],
            ['address', 'Address'],
            ['licence_no', 'Driving licence number'],
            ['licence_expiry', 'Licence expiry', false, 'date'],
            ['emergency_name', 'Emergency contact name'],
            ['emergency_phone', 'Emergency contact phone'],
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
          <button className="primary">Save rider</button>
        </form>
      )}

      <div className="card">
        <div className="filters">
          <input placeholder="Search name, phone or motorcycle" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <table>
          <thead>
            <tr><th>Name</th><th>Phone</th><th>Motorcycle</th><th>Status</th><th className="r">Balance</th></tr>
          </thead>
          <tbody>
            {items.map((x) => (
              <tr key={x.id} className="clickable" onClick={() => open(x.id)}>
                <td>{x.full_name}</td>
                <td>{x.phone}</td>
                <td>{x.registration_no || '—'}</td>
                <td><span className={`pill ${x.status}`}>{x.status}</span></td>
                <td className={`r ${x.balance > 0 ? 'owed' : ''}`}>
                  {x.balance > 0 ? `${money(x.balance)} owed` : x.balance < 0 ? `${money(-x.balance)} credit` : 'Clear'}
                </td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan="5" className="muted">No riders match.</td></tr>}
          </tbody>
        </table>
      </div>

      {r && (
        <section className="card">
          <div className="toolbar">
            <h3>{r.full_name}</h3>
            <button className="link" onClick={() => setDetail(null)}>Close details</button>
          </div>

          {!editing ? (
            <>
              <div className="details">
                <div><span className="muted">Phone</span><br />{r.phone}</div>
                <div>
                  <span className="muted">National ID</span><br />{r.national_id || '—'}{' '}
                  {r.national_id && <button className="link" onClick={() => open(r.id, true)}>Reveal</button>}
                </div>
                <div><span className="muted">Address</span><br />{r.address || '—'}</div>
                <div><span className="muted">Licence</span><br />{r.licence_no || '—'}{r.licence_expiry ? `, expires ${r.licence_expiry}` : ''}</div>
                <div><span className="muted">Emergency contact</span><br />{r.emergency_name ? `${r.emergency_name} ${r.emergency_phone || ''}` : '—'}</div>
                <div><span className="muted">Status</span><br /><span className={`pill ${r.status}`}>{r.status}</span></div>
                <div>
                  <span className="muted">Balance</span><br />
                  <strong className={detail.balance > 0 ? 'owed' : ''}>
                    {detail.balance > 0 ? `${money(detail.balance)} owed` : detail.balance < 0 ? `${money(-detail.balance)} credit` : 'Clear'}
                  </strong>
                </div>
              </div>
              <div className="actions">
                <button onClick={startEdit}>Edit details</button>
                {r.status !== 'active' && <button onClick={() => changeStatus('active')}>Activate</button>}
                {r.status !== 'suspended' && <button onClick={() => changeStatus('suspended')}>Suspend</button>}
                {r.status !== 'inactive' && <button className="danger" onClick={() => changeStatus('inactive')}>Deactivate</button>}
              </div>
            </>
          ) : (
            <form className="grid-form" onSubmit={saveEdit}>
              {[
                ['full_name', 'Full name'], ['phone', 'Phone number'],
                ['national_id', 'National ID (leave blank to keep current)'], ['address', 'Address'],
                ['licence_no', 'Licence number'], ['licence_expiry', 'Licence expiry', 'date'],
                ['emergency_name', 'Emergency contact name'], ['emergency_phone', 'Emergency contact phone'],
              ].map(([key, label, type]) => (
                <label key={key}>
                  {label}
                  <input
                    type={type || 'text'}
                    value={editForm[key] ?? ''}
                    onChange={(e) => setEditForm({ ...editForm, [key]: e.target.value })}
                  />
                </label>
              ))}
              <label className="span-2">
                Notes
                <textarea value={editForm.notes ?? ''} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
              </label>
              <div className="actions span-2">
                <button className="primary">Save</button>
                <button type="button" onClick={() => setEditing(false)}>Cancel</button>
              </div>
            </form>
          )}

          <h4>Assignment history</h4>
          <table>
            <thead><tr><th>Motorcycle</th><th>From</th><th>To</th></tr></thead>
            <tbody>
              {detail.assignments.map((a) => (
                <tr key={a.id}><td>{a.registration_no}</td><td>{a.start_date}</td><td>{a.end_date || 'current'}</td></tr>
              ))}
              {detail.assignments.length === 0 && <tr><td colSpan="3" className="muted">No motorcycle yet.</td></tr>}
            </tbody>
          </table>

          <h4>Weekly charges</h4>
          <table>
            <thead><tr><th>Week of</th><th>Due</th><th className="r">Charged</th><th className="r">Paid</th><th>Status</th></tr></thead>
            <tbody>
              {detail.obligations.map((o) => {
                const st = o.paid >= o.amount ? 'paid' : o.paid > 0 ? 'partial' : o.due_date < new Date().toISOString().slice(0, 10) ? 'overdue' : 'unpaid';
                return (
                  <tr key={o.id}>
                    <td>{o.week_start}</td>
                    <td>{o.due_date}</td>
                    <td className="r">{money(o.amount)}</td>
                    <td className="r">{money(o.paid)}</td>
                    <td><span className={`pill ${st}`}>{st}</span></td>
                  </tr>
                );
              })}
              {detail.obligations.length === 0 && <tr><td colSpan="5" className="muted">No charges yet.</td></tr>}
            </tbody>
          </table>

          <h4>Payments</h4>
          <table>
            <thead><tr><th>Date</th><th>Method</th><th>Reference</th><th className="r">Amount</th></tr></thead>
            <tbody>
              {detail.payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.paid_on}</td>
                  <td>{METHOD_LABELS[p.method] || p.method}</td>
                  <td>{p.reference || '—'}</td>
                  <td className="r">{money(p.amount)}</td>
                </tr>
              ))}
              {detail.payments.length === 0 && <tr><td colSpan="4" className="muted">No payments yet.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
