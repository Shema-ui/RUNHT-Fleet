import { useEffect, useState } from 'react';
import { api, money } from '../api.js';

const todayLocal = () => new Date().toLocaleDateString('en-CA');
const BLANK = { motorcycle_id: '', service_type: '', service_date: '', odometer_km: '', cost: '', next_service_date: '', notes: '' };
const SERVICE_TYPES = ['Routine service', 'Oil change', 'Brake repair', 'Tyres', 'Electrical', 'Accident repair', 'Other'];

export default function Maintenance() {
  const [records, setRecords] = useState([]);
  const [due, setDue] = useState([]);
  const [motorcycles, setMotorcycles] = useState([]);
  const [form, setForm] = useState({ ...BLANK, service_date: todayLocal() });
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function load() {
    api('/maintenance').then((d) => setRecords(d.records)).catch((e) => setError(e.message));
    api('/maintenance/due').then((d) => setDue(d.due)).catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
    api('/motorcycles').then((d) => setMotorcycles(d.motorcycles)).catch(() => {});
  }, []);

  function startEdit(r) {
    setEditingId(r.id);
    setForm({
      motorcycle_id: r.motorcycle_id,
      service_type: r.service_type,
      service_date: r.service_date,
      odometer_km: r.odometer_km ?? '',
      cost: r.cost,
      next_service_date: r.next_service_date || '',
      notes: r.notes || '',
    });
    setMessage('');
  }

  function reset() {
    setEditingId(null);
    setForm({ ...BLANK, service_date: todayLocal() });
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    const body = { ...form, cost: form.cost === '' ? 0 : Number(form.cost) };
    try {
      if (editingId) {
        await api(`/maintenance/${editingId}`, { method: 'PUT', body });
        setMessage('Service record corrected. The change is recorded in the audit log.');
      } else {
        await api('/maintenance', { method: 'POST', body });
        setMessage('Service record saved.');
      }
      reset();
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <h2>Maintenance</h2>
      {message && <div className="notice">{message}</div>}
      {error && <div className="error">{error}</div>}

      <section className="card">
        <h3>Due for service (overdue or within 30 days)</h3>
        {due.length === 0 ? (
          <p className="muted">Nothing due.</p>
        ) : (
          <table>
            <thead><tr><th>Motorcycle</th><th>Last service</th><th>Type</th><th>Next service</th></tr></thead>
            <tbody>
              {due.map((d) => (
                <tr key={d.motorcycle_id}>
                  <td>{d.registration_no}</td>
                  <td>{d.last_service}</td>
                  <td>{d.service_type}</td>
                  <td><span className={`pill ${d.next_service_date < todayLocal() ? 'overdue' : 'unpaid'}`}>{d.next_service_date}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <form className="card grid-form" onSubmit={save}>
        <h3 className="span-2">{editingId ? `Correct service #${editingId}` : 'Record a service or repair'}</h3>
        <label>
          Motorcycle *
          <select required value={form.motorcycle_id} onChange={(e) => setForm({ ...form, motorcycle_id: e.target.value })}>
            <option value="">Choose a motorcycle</option>
            {motorcycles.map((m) => <option key={m.id} value={m.id}>{m.registration_no}</option>)}
          </select>
        </label>
        <label>
          Service type *
          <input
            list="service-types"
            required
            maxLength={80}
            value={form.service_type}
            onChange={(e) => setForm({ ...form, service_type: e.target.value })}
          />
          <datalist id="service-types">
            {SERVICE_TYPES.map((s) => <option key={s} value={s} />)}
          </datalist>
        </label>
        <label>
          Service date *
          <input type="date" required value={form.service_date} onChange={(e) => setForm({ ...form, service_date: e.target.value })} />
        </label>
        <label>
          Odometer (km)
          <input type="number" min="0" value={form.odometer_km} onChange={(e) => setForm({ ...form, odometer_km: e.target.value })} />
        </label>
        <label>
          Cost (RWF)
          <input type="number" min="0" step="1" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
        </label>
        <label>
          Next service date
          <input type="date" value={form.next_service_date} onChange={(e) => setForm({ ...form, next_service_date: e.target.value })} />
        </label>
        <label className="span-2">
          Notes
          <input maxLength={255} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </label>
        <div className="actions span-2">
          <button className="primary">{editingId ? 'Save correction' : 'Save service record'}</button>
          {editingId && <button type="button" onClick={reset}>Cancel</button>}
        </div>
      </form>

      <section className="card">
        <h3>Service history</h3>
        <table>
          <thead>
            <tr><th>Date</th><th>Motorcycle</th><th>Type</th><th className="r">Odometer</th><th className="r">Cost</th><th>Next service</th><th></th></tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>{r.service_date}</td>
                <td>{r.registration_no}</td>
                <td>{r.service_type}{r.notes ? <div className="muted">{r.notes}</div> : null}</td>
                <td className="r">{r.odometer_km ?? '—'}</td>
                <td className="r">{money(r.cost)}</td>
                <td>{r.next_service_date || '—'}</td>
                <td><button className="link" onClick={() => startEdit(r)}>Correct</button></td>
              </tr>
            ))}
            {records.length === 0 && <tr><td colSpan="7" className="muted">No service records yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
