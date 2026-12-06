const express = require('express');
const pool = require('../db');
const { withTransaction } = pool;
const { requireRole } = require('../auth');
const { audit } = require('../audit');
const { wrap, ValidationError } = require('../http');
const v = require('../validate');
const { openObligations, riderBalance } = require('../obligations');

const router = express.Router();
const writer = requireRole('super_admin', 'admin');
const PHONE = /^\+?[0-9 ()-]{7,30}$/;
// Only the last four characters of a national ID are shown. The full number needs an explicit reveal.
const maskId = (id) => (id ? `•••• ${String(id).slice(-4)}` : null);

function cleanRider(src) {
  const phone = v.requiredText(src.phone, 'Phone number', 30);
  if (!PHONE.test(phone)) throw new ValidationError('The phone number looks invalid. Use digits, optionally starting with +.');
  return {
    full_name: v.requiredText(src.full_name, 'Full name', 120),
    phone,
    national_id: v.optionalText(src.national_id, 'National ID', 40),
    address: v.optionalText(src.address, 'Address', 255),
    licence_no: v.optionalText(src.licence_no, 'Licence number', 40),
    licence_expiry: v.optionalDate(src.licence_expiry, 'Licence expiry'),
    emergency_name: v.optionalText(src.emergency_name, 'Emergency contact name', 120),
    emergency_phone: v.optionalText(src.emergency_phone, 'Emergency contact phone', 30),
    notes: v.optionalText(src.notes, 'Notes', 2000),
  };
}

router.get(
  '/',
  wrap(async (req, res) => {
    const q = `%${v.str(req.query.q)}%`;
    const params = [q, q, q];
    let statusSql = '';
    const status = v.str(req.query.status);
    if (status) {
      v.oneOf(status, ['active', 'suspended', 'inactive'], 'Status');
      statusSql = 'AND r.status = ?';
      params.push(status);
    }
    const [rows] = await pool.query(
      `SELECT r.id, r.full_name, r.phone, r.national_id, r.status, r.licence_expiry, m.registration_no,
              (SELECT COALESCE(SUM(amount), 0) FROM weekly_obligations WHERE rider_id = r.id)
            - (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE rider_id = r.id) AS balance
       FROM riders r
       LEFT JOIN assignments a ON a.rider_id = r.id AND a.end_date IS NULL
       LEFT JOIN motorcycles m ON m.id = a.motorcycle_id
       WHERE (r.full_name LIKE ? OR r.phone LIKE ? OR COALESCE(m.registration_no, '') LIKE ?)
       ${statusSql}
       ORDER BY r.full_name
       LIMIT 500`,
      params
    );
    res.json({
      riders: rows.map((r) => ({ ...r, national_id: maskId(r.national_id), balance: Number(r.balance) })),
    });
  })
);

router.get(
  '/:id',
  wrap(async (req, res) => {
    const [[rider]] = await pool.query('SELECT * FROM riders WHERE id = ?', [req.params.id]);
    if (!rider) throw new ValidationError('Rider not found.', 404);

    let nationalId = maskId(rider.national_id);
    if (req.query.reveal === '1' && rider.national_id && ['super_admin', 'admin'].includes(req.user.role)) {
      await audit(null, req.user.id, 'national_id_revealed', 'rider', rider.id, null);
      nationalId = rider.national_id;
    }

    const [assignments] = await pool.query(
      `SELECT a.id, a.start_date, a.end_date, a.weekly_rate, m.id AS motorcycle_id, m.registration_no
       FROM assignments a JOIN motorcycles m ON m.id = a.motorcycle_id
       WHERE a.rider_id = ?
       ORDER BY a.start_date DESC, a.id DESC`,
      [rider.id]
    );
    const [obligations] = await pool.query(
      `SELECT o.id, o.week_start, o.due_date, o.amount, COALESCE(SUM(pa.amount), 0) AS paid
       FROM weekly_obligations o
       LEFT JOIN payment_allocations pa ON pa.obligation_id = o.id
       WHERE o.rider_id = ?
       GROUP BY o.id
       ORDER BY o.week_start DESC
       LIMIT 104`,
      [rider.id]
    );
    const [payments] = await pool.query(
      `SELECT id, amount, paid_on, method, reference, notes
       FROM payments WHERE rider_id = ?
       ORDER BY paid_on DESC, id DESC LIMIT 200`,
      [rider.id]
    );

    res.json({
      rider: { ...rider, national_id: nationalId },
      balance: await riderBalance(pool, rider.id),
      open_obligations: await openObligations(pool, rider.id),
      assignments,
      obligations: obligations.map((o) => ({ ...o, paid: Number(o.paid) })),
      payments,
    });
  })
);

router.post(
  '/',
  writer,
  wrap(async (req, res) => {
    const data = cleanRider(req.body || {});
    const id = await withTransaction(async (conn) => {
      const [r] = await conn.query('INSERT INTO riders SET ?', [{ ...data, status: 'active' }]);
      await audit(conn, req.user.id, 'rider_created', 'rider', r.insertId, { full_name: data.full_name });
      return r.insertId;
    });
    res.status(201).json({ id });
  })
);

router.put(
  '/:id',
  writer,
  wrap(async (req, res) => {
    const body = req.body || {};
    await withTransaction(async (conn) => {
      const [[existing]] = await conn.query('SELECT * FROM riders WHERE id = ? FOR UPDATE', [req.params.id]);
      if (!existing) throw new ValidationError('Rider not found.', 404);
      // A masked ID sent back from the form (or nothing) must not overwrite the stored number.
      const incomingId = body.national_id;
      const keepId = incomingId === undefined || String(incomingId).startsWith('•');
      const data = cleanRider({ ...existing, ...body, national_id: keepId ? existing.national_id : incomingId });
      await conn.query('UPDATE riders SET ? WHERE id = ?', [data, existing.id]);
      await audit(conn, req.user.id, 'rider_updated', 'rider', existing.id, null);
    });
    res.json({ ok: true });
  })
);

// Suspending or deactivating a rider is blocked while a motorcycle is assigned. History is never deleted.
router.post(
  '/:id/status',
  writer,
  wrap(async (req, res) => {
    const status = v.oneOf(v.str((req.body || {}).status), ['active', 'suspended', 'inactive'], 'Status');
    await withTransaction(async (conn) => {
      const [[rider]] = await conn.query('SELECT id, full_name, status FROM riders WHERE id = ? FOR UPDATE', [req.params.id]);
      if (!rider) throw new ValidationError('Rider not found.', 404);
      if (status !== 'active') {
        const [open] = await conn.query(
          'SELECT id FROM assignments WHERE rider_id = ? AND end_date IS NULL',
          [rider.id]
        );
        if (open.length) throw new ValidationError('Unassign this rider\'s motorcycle first.', 409);
      }
      await conn.query('UPDATE riders SET status = ? WHERE id = ?', [status, rider.id]);
      await audit(conn, req.user.id, 'rider_status', 'rider', rider.id, { from: rider.status, to: status });
    });
    res.json({ ok: true });
  })
);

module.exports = router;
