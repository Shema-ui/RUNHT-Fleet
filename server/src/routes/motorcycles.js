const express = require('express');
const pool = require('../db');
const { withTransaction } = pool;
const config = require('../config');
const { requireRole } = require('../auth');
const { audit } = require('../audit');
const { wrap, ValidationError } = require('../http');
const v = require('../validate');
const { generateObligations } = require('../obligations');
const { localDate, mondayOf } = require('../dates');

const router = express.Router();
const writer = requireRole('super_admin', 'admin');
// 'assigned' is set only by assigning or unassigning, never typed in directly.
const SETTABLE_STATUS = ['available', 'maintenance', 'inactive'];
const today = () => localDate(new Date(), config.tzOffsetHours);

function cleanMotorcycle(src) {
  return {
    registration_no: v.requiredText(src.registration_no, 'Registration number', 20).toUpperCase(),
    make: v.requiredText(src.make, 'Make', 60),
    model: v.requiredText(src.model, 'Model', 60),
    year: v.optionalWhole(src.year, 'Year', 1980, 2100),
    colour: v.optionalText(src.colour, 'Colour', 40),
    chassis_no: v.optionalText(src.chassis_no, 'Chassis number', 60),
    engine_no: v.optionalText(src.engine_no, 'Engine number', 60),
    purchase_price: v.optionalWhole(src.purchase_price, 'Purchase price', 0, 10000000000),
    purchase_date: v.optionalDate(src.purchase_date, 'Purchase date'),
    insurance_expiry: v.optionalDate(src.insurance_expiry, 'Insurance expiry'),
    inspection_expiry: v.optionalDate(src.inspection_expiry, 'Inspection expiry'),
    notes: v.optionalText(src.notes, 'Notes', 2000),
  };
}

// Search and filter. Status 'assigned' is derived from the open assignment.
router.get(
  '/',
  wrap(async (req, res) => {
    const q = `%${v.str(req.query.q)}%`;
    const params = [q, q, q, q];
    let statusSql = '';
    const status = v.str(req.query.status);
    if (status) {
      v.oneOf(status, ['available', 'assigned', 'maintenance', 'inactive'], 'Status');
      statusSql = 'AND m.status = ?';
      params.push(status);
    }
    const [rows] = await pool.query(
      `SELECT m.id, m.registration_no, m.make, m.model, m.year, m.colour, m.status,
              m.insurance_expiry, m.inspection_expiry,
              r.id AS rider_id, r.full_name AS rider_name
       FROM motorcycles m
       LEFT JOIN assignments a ON a.motorcycle_id = m.id AND a.end_date IS NULL
       LEFT JOIN riders r ON r.id = a.rider_id
       WHERE (m.registration_no LIKE ? OR m.make LIKE ? OR m.model LIKE ? OR COALESCE(r.full_name, '') LIKE ?)
       ${statusSql}
       ORDER BY m.registration_no
       LIMIT 500`,
      params
    );
    res.json({ motorcycles: rows });
  })
);

router.get(
  '/:id',
  wrap(async (req, res) => {
    const [[moto]] = await pool.query('SELECT * FROM motorcycles WHERE id = ?', [req.params.id]);
    if (!moto) throw new ValidationError('Motorcycle not found.', 404);
    const [assignments] = await pool.query(
      `SELECT a.id, a.start_date, a.end_date, a.weekly_rate, r.id AS rider_id, r.full_name
       FROM assignments a JOIN riders r ON r.id = a.rider_id
       WHERE a.motorcycle_id = ?
       ORDER BY a.start_date DESC, a.id DESC`,
      [moto.id]
    );
    res.json({ motorcycle: moto, assignments });
  })
);

router.post(
  '/',
  writer,
  wrap(async (req, res) => {
    const body = req.body || {};
    const data = cleanMotorcycle(body);
    const status = v.oneOf(v.str(body.status) || 'available', SETTABLE_STATUS, 'Status');
    const id = await withTransaction(async (conn) => {
      const [r] = await conn.query('INSERT INTO motorcycles SET ?', [{ ...data, status }]);
      await audit(conn, req.user.id, 'motorcycle_created', 'motorcycle', r.insertId, {
        registration_no: data.registration_no,
      });
      return r.insertId;
    });
    res.status(201).json({ id });
  })
);

// Partial update: fields not sent keep their current values.
router.put(
  '/:id',
  writer,
  wrap(async (req, res) => {
    const body = req.body || {};
    const result = await withTransaction(async (conn) => {
      const [[existing]] = await conn.query('SELECT * FROM motorcycles WHERE id = ? FOR UPDATE', [req.params.id]);
      if (!existing) throw new ValidationError('Motorcycle not found.', 404);
      const data = cleanMotorcycle({ ...existing, ...body });

      const [open] = await conn.query(
        'SELECT id FROM assignments WHERE motorcycle_id = ? AND end_date IS NULL',
        [existing.id]
      );
      let status;
      if (open.length) {
        if (v.str(body.status) && v.str(body.status) !== 'assigned') {
          throw new ValidationError('This motorcycle is assigned to a rider. Unassign it before changing its status.', 409);
        }
        status = 'assigned';
      } else {
        const requested = v.str(body.status) || (existing.status === 'assigned' ? 'available' : existing.status);
        status = v.oneOf(requested, SETTABLE_STATUS, 'Status');
      }

      await conn.query('UPDATE motorcycles SET ?, status = ? WHERE id = ?', [data, status, existing.id]);
      await audit(conn, req.user.id, 'motorcycle_updated', 'motorcycle', existing.id, {
        status: [existing.status, status],
      });
      return { id: existing.id };
    });
    res.json(result);
  })
);

// Assigns a motorcycle to an active rider. Both rows are locked so two requests cannot take the same bike or rider.
router.post(
  '/:id/assign',
  writer,
  wrap(async (req, res) => {
    const body = req.body || {};
    const riderId = v.whole(body.rider_id, 'Rider', 1, 2147483647);
    const startDate = v.optionalDate(body.start_date, 'Start date') || today();

    const assignmentId = await withTransaction(async (conn) => {
      const [[moto]] = await conn.query(
        'SELECT id, registration_no, status FROM motorcycles WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (!moto) throw new ValidationError('Motorcycle not found.', 404);
      if (moto.status === 'maintenance' || moto.status === 'inactive') {
        throw new ValidationError(
          `This motorcycle is ${moto.status === 'maintenance' ? 'under maintenance' : 'inactive'}. Set it to Available first.`,
          409
        );
      }
      const [motoOpen] = await conn.query(
        'SELECT id FROM assignments WHERE motorcycle_id = ? AND end_date IS NULL',
        [moto.id]
      );
      if (motoOpen.length) throw new ValidationError('This motorcycle is already assigned. Unassign it first.', 409);

      const [[rider]] = await conn.query(
        'SELECT id, full_name, status FROM riders WHERE id = ? FOR UPDATE',
        [riderId]
      );
      if (!rider) throw new ValidationError('Rider not found.', 404);
      if (rider.status !== 'active') {
        throw new ValidationError(`${rider.full_name} is ${rider.status}. Only active riders can be assigned.`, 409);
      }
      const [riderOpen] = await conn.query(
        'SELECT id FROM assignments WHERE rider_id = ? AND end_date IS NULL',
        [riderId]
      );
      if (riderOpen.length) {
        throw new ValidationError(`${rider.full_name} already has a motorcycle. Unassign it first.`, 409);
      }

      const [r] = await conn.query(
        'INSERT INTO assignments (motorcycle_id, rider_id, start_date, weekly_rate) VALUES (?, ?, ?, ?)',
        [moto.id, riderId, startDate, config.weeklyRateRwf]
      );
      await conn.query("UPDATE motorcycles SET status = 'assigned' WHERE id = ?", [moto.id]);
      await audit(conn, req.user.id, 'assignment_created', 'assignment', r.insertId, {
        motorcycle: moto.registration_no,
        rider_id: riderId,
        start_date: startDate,
        weekly_rate: config.weeklyRateRwf,
      });
      return r.insertId;
    });

    await generateObligations({ riderId });
    res.status(201).json({ id: assignmentId });
  })
);

// Ends the open assignment. The history row is kept. Unpaid weeks charged after the end date are
// removed, and paid weeks are kept.
router.post(
  '/:id/unassign',
  writer,
  wrap(async (req, res) => {
    const body = req.body || {};
    const riderId = await withTransaction(async (conn) => {
      const [[moto]] = await conn.query(
        'SELECT id, registration_no FROM motorcycles WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (!moto) throw new ValidationError('Motorcycle not found.', 404);
      const [[current]] = await conn.query(
        'SELECT * FROM assignments WHERE motorcycle_id = ? AND end_date IS NULL FOR UPDATE',
        [moto.id]
      );
      if (!current) throw new ValidationError('This motorcycle is not assigned to anyone.', 409);

      const endDate = v.optionalDate(body.end_date, 'End date') || today();
      if (endDate < current.start_date) throw new ValidationError('The end date cannot be before the start date.');

      await conn.query('UPDATE assignments SET end_date = ? WHERE id = ?', [endDate, current.id]);
      await conn.query("UPDATE motorcycles SET status = 'available' WHERE id = ?", [moto.id]);
      const [del] = await conn.query(
        `DELETE o FROM weekly_obligations o
         LEFT JOIN payment_allocations pa ON pa.obligation_id = o.id
         WHERE o.assignment_id = ? AND o.week_start > ? AND pa.id IS NULL`,
        [current.id, mondayOf(endDate)]
      );
      await audit(conn, req.user.id, 'assignment_ended', 'assignment', current.id, {
        motorcycle: moto.registration_no,
        end_date: endDate,
        unpaid_weeks_removed: del.affectedRows,
      });
      return current.rider_id;
    });

    await generateObligations({ riderId });
    res.json({ ok: true });
  })
);

module.exports = router;
