const express = require('express');
const pool = require('../db');
const config = require('../config');
const { requireRole } = require('../auth');
const { audit } = require('../audit');
const { wrap, ValidationError } = require('../http');
const v = require('../validate');
const { localDate } = require('../dates');

const router = express.Router();
const recorder = requireRole('super_admin', 'admin', 'operator');
const writer = requireRole('super_admin', 'admin');
const CATEGORIES = ['fuel', 'repair', 'servicing', 'spare_parts', 'insurance', 'gps_subscription', 'other'];
const today = () => localDate(new Date(), config.tzOffsetHours);

function cleanExpense(src) {
  const date = v.requiredDate(src.expense_date, 'Date');
  if (date > today()) throw new ValidationError('The expense date cannot be in the future.');
  return {
    expense_date: date,
    category: v.oneOf(v.str(src.category), CATEGORIES, 'Category'),
    amount: v.money(src.amount, 'Amount'),
    description: v.requiredText(src.description, 'Description', 255),
    motorcycle_id: v.optionalWhole(src.motorcycle_id, 'Motorcycle', 1, 2147483647),
  };
}

router.get(
  '/',
  wrap(async (req, res) => {
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.from) {
      where += ' AND e.expense_date >= ?';
      params.push(v.requiredDate(req.query.from, 'From date'));
    }
    if (req.query.to) {
      where += ' AND e.expense_date <= ?';
      params.push(v.requiredDate(req.query.to, 'To date'));
    }
    if (req.query.category) {
      where += ' AND e.category = ?';
      params.push(v.oneOf(v.str(req.query.category), CATEGORIES, 'Category'));
    }
    if (req.query.motorcycle_id) {
      where += ' AND e.motorcycle_id = ?';
      params.push(v.whole(req.query.motorcycle_id, 'Motorcycle', 1, 2147483647));
    }
    const [rows] = await pool.query(
      `SELECT e.id, e.expense_date, e.category, e.amount, e.description, e.motorcycle_id,
              m.registration_no, u.name AS recorded_by
       FROM expenses e
       LEFT JOIN motorcycles m ON m.id = e.motorcycle_id
       JOIN users u ON u.id = e.recorded_by
       ${where}
       ORDER BY e.expense_date DESC, e.id DESC
       LIMIT 500`,
      params
    );
    const total = rows.reduce((sum, r) => sum + Number(r.amount), 0);
    res.json({ expenses: rows, total });
  })
);

router.post(
  '/',
  recorder,
  wrap(async (req, res) => {
    const data = cleanExpense(req.body || {});
    const id = await pool.withTransaction(async (conn) => {
      const [r] = await conn.query('INSERT INTO expenses SET ?', [{ ...data, recorded_by: req.user.id }]);
      await audit(conn, req.user.id, 'expense_created', 'expense', r.insertId, {
        category: data.category,
        amount: data.amount,
        expense_date: data.expense_date,
      });
      return r.insertId;
    });
    res.status(201).json({ id });
  })
);

// Corrections are allowed but logged with the old and new amounts. Expenses are never deleted.
router.put(
  '/:id',
  writer,
  wrap(async (req, res) => {
    await pool.withTransaction(async (conn) => {
      const [[existing]] = await conn.query('SELECT * FROM expenses WHERE id = ? FOR UPDATE', [req.params.id]);
      if (!existing) throw new ValidationError('Expense not found.', 404);
      const data = cleanExpense({ ...existing, ...(req.body || {}) });
      await conn.query('UPDATE expenses SET ? WHERE id = ?', [data, existing.id]);
      await audit(conn, req.user.id, 'expense_updated', 'expense', existing.id, {
        amount: [Number(existing.amount), data.amount],
        category: [existing.category, data.category],
      });
    });
    res.json({ ok: true });
  })
);

module.exports = router;
