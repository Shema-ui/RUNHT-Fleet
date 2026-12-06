const express = require('express');
const pool = require('../db');
const config = require('../config');
const { requireRole } = require('../auth');
const { audit } = require('../audit');
const { wrap, ValidationError } = require('../http');
const v = require('../validate');
const { localDate, addDays } = require('../dates');

const router = express.Router();
const recorder = requireRole('super_admin', 'admin', 'operator');
const writer = requireRole('super_admin', 'admin');
const today = () => localDate(new Date(), config.tzOffsetHours);

function cleanRecord(src) {
  const serviceDate = v.requiredDate(src.service_date, 'Service date');
  if (serviceDate > today()) throw new ValidationError('The service date cannot be in the future.');
  return {
    motorcycle_id: v.whole(src.motorcycle_id, 'Motorcycle', 1, 2147483647),
    service_type: v.requiredText(src.service_type, 'Service type', 80),
    service_date: serviceDate,
    odometer_km: v.optionalWhole(src.odometer_km, 'Odometer', 0, 2000000),
    cost: v.whole(src.cost === '' || src.cost === undefined || src.cost === null ? 0 : src.cost, 'Cost', 0, 10000000),
    next_service_date: v.optionalDate(src.next_service_date, 'Next service date'),
    notes: v.optionalText(src.notes, 'Notes', 255),
  };
}

router.get(
  '/',
  wrap(async (req, res) => {
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.motorcycle_id) {
      where += ' AND r.motorcycle_id = ?';
      params.push(v.whole(req.query.motorcycle_id, 'Motorcycle', 1, 2147483647));
    }
    const [rows] = await pool.query(
      `SELECT r.id, r.motorcycle_id, m.registration_no, r.service_type, r.service_date, r.odometer_km,
              r.cost, r.next_service_date, r.notes
       FROM maintenance_records r
       JOIN motorcycles m ON m.id = r.motorcycle_id
       ${where}
       ORDER BY r.service_date DESC, r.id DESC
       LIMIT 300`,
      params
    );
    res.json({ records: rows });
  })
);

// Motorcycles whose most recent service set a next-service date that is overdue or due within 30 days.
router.get(
  '/due',
  wrap(async (req, res) => {
    const horizon = addDays(today(), 30);
    const [rows] = await pool.query(
      `SELECT m.id AS motorcycle_id, m.registration_no, x.service_type, x.service_date AS last_service,
              x.next_service_date
       FROM motorcycles m
       JOIN (SELECT motorcycle_id, MAX(id) AS last_id FROM maintenance_records GROUP BY motorcycle_id) l
         ON l.motorcycle_id = m.id
       JOIN maintenance_records x ON x.id = l.last_id
       WHERE m.status <> 'inactive' AND x.next_service_date IS NOT NULL AND x.next_service_date <= ?
       ORDER BY x.next_service_date`,
      [horizon]
    );
    res.json({ due: rows, horizon });
  })
);

router.post(
  '/',
  recorder,
  wrap(async (req, res) => {
    const data = cleanRecord(req.body || {});
    const id = await pool.withTransaction(async (conn) => {
      const [r] = await conn.query('INSERT INTO maintenance_records SET ?', [{ ...data, recorded_by: req.user.id }]);
      await audit(conn, req.user.id, 'maintenance_recorded', 'maintenance', r.insertId, {
        motorcycle_id: data.motorcycle_id,
        service_type: data.service_type,
        cost: data.cost,
      });
      return r.insertId;
    });
    res.status(201).json({ id });
  })
);

router.put(
  '/:id',
  writer,
  wrap(async (req, res) => {
    await pool.withTransaction(async (conn) => {
      const [[existing]] = await conn.query('SELECT * FROM maintenance_records WHERE id = ? FOR UPDATE', [req.params.id]);
      if (!existing) throw new ValidationError('Service record not found.', 404);
      const data = cleanRecord({ ...existing, ...(req.body || {}) });
      await conn.query('UPDATE maintenance_records SET ? WHERE id = ?', [data, existing.id]);
      await audit(conn, req.user.id, 'maintenance_updated', 'maintenance', existing.id, {
        cost: [Number(existing.cost), data.cost],
      });
    });
    res.json({ ok: true });
  })
);

module.exports = router;
