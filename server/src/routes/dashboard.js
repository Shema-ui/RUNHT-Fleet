// Every figure is calculated from database rows. Nothing is stored or estimated here.
const express = require('express');
const pool = require('../db');
const config = require('../config');
const { localDate, mondayOf, addDays } = require('../dates');
const { wrap } = require('../http');

const router = express.Router();
const num = (v) => Number(v || 0);

router.get(
  '/',
  wrap(async (req, res) => {
    const today = localDate(new Date(), config.tzOffsetHours);
    const weekStart = mondayOf(today);
    const monthStart = `${today.slice(0, 8)}01`;
    const horizon = addDays(today, 30);

    const [[fleet]] = await pool.query(
      `SELECT COUNT(*) AS total,
              SUM(status <> 'inactive') AS active,
              SUM(status = 'assigned') AS assigned,
              SUM(status = 'available') AS available,
              SUM(status = 'maintenance') AS maintenance
       FROM motorcycles`
    );
    const [[riders]] = await pool.query(
      "SELECT COUNT(*) AS total, SUM(status = 'active') AS active FROM riders"
    );
    const [[expected]] = await pool.query(
      `SELECT COALESCE(SUM(a.weekly_rate), 0) AS amount
       FROM assignments a JOIN riders r ON r.id = a.rider_id
       WHERE a.end_date IS NULL AND r.status = 'active'`
    );
    const [[thisWeek]] = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS amount FROM payments WHERE paid_on BETWEEN ? AND ?',
      [weekStart, addDays(weekStart, 6)]
    );
    const [[month]] = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS amount FROM payments WHERE paid_on BETWEEN ? AND ?',
      [monthStart, today]
    );
    const [[expenses]] = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS amount FROM expenses WHERE expense_date BETWEEN ? AND ?',
      [monthStart, today]
    );
    // Outstanding: what riders owe in total (positive balances only, credits are not netted off).
    const [[outstanding]] = await pool.query(
      `SELECT COALESCE(SUM(GREATEST(bal, 0)), 0) AS amount FROM (
         SELECT (SELECT COALESCE(SUM(amount), 0) FROM weekly_obligations WHERE rider_id = r.id)
              - (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE rider_id = r.id) AS bal
         FROM riders r) x`
    );
    // Overdue: unpaid parts of obligations whose due date has passed.
    const [[overdue]] = await pool.query(
      `SELECT COALESCE(SUM(x.owed), 0) AS amount FROM (
         SELECT o.due_date, o.amount - COALESCE(SUM(a.amount), 0) AS owed
         FROM weekly_obligations o
         LEFT JOIN payment_allocations a ON a.obligation_id = o.id
         GROUP BY o.id) x
       WHERE x.due_date < ? AND x.owed > 0`,
      [today]
    );
    const [alerts] = await pool.query(
      `SELECT 'Motorcycle' AS kind, registration_no AS label, 'Insurance' AS item, insurance_expiry AS due
         FROM motorcycles
        WHERE status <> 'inactive' AND insurance_expiry IS NOT NULL AND insurance_expiry <= ?
       UNION ALL
       SELECT 'Motorcycle', registration_no, 'Inspection', inspection_expiry
         FROM motorcycles
        WHERE status <> 'inactive' AND inspection_expiry IS NOT NULL AND inspection_expiry <= ?
       UNION ALL
       SELECT 'Rider', full_name, 'Driving licence', licence_expiry
         FROM riders
        WHERE status = 'active' AND licence_expiry IS NOT NULL AND licence_expiry <= ?
       ORDER BY due
       LIMIT 50`,
      [horizon, horizon, horizon]
    );
    const [recentPayments] = await pool.query(
      `SELECT p.id, p.amount, p.paid_on, p.method, p.reference, r.full_name
       FROM payments p JOIN riders r ON r.id = p.rider_id
       ORDER BY p.paid_on DESC, p.id DESC LIMIT 8`
    );
    const [activity] = await pool.query(
      `SELECT a.id, a.start_date, a.end_date, m.registration_no, r.full_name
       FROM assignments a
       JOIN motorcycles m ON m.id = a.motorcycle_id
       JOIN riders r ON r.id = a.rider_id
       ORDER BY a.id DESC LIMIT 8`
    );

    const revenueMonth = num(month.amount);
    const expensesMonth = num(expenses.amount);
    res.json({
      asOf: today,
      weeklyRate: config.weeklyRateRwf,
      motorcycles: {
        total: num(fleet.total),
        active: num(fleet.active),
        assigned: num(fleet.assigned),
        available: num(fleet.available),
        maintenance: num(fleet.maintenance),
      },
      riders: { total: num(riders.total), active: num(riders.active) },
      expectedWeekly: num(expected.amount),
      collectedThisWeek: num(thisWeek.amount),
      outstanding: num(outstanding.amount),
      overdue: num(overdue.amount),
      revenueMonth,
      expensesMonth,
      netMonth: revenueMonth - expensesMonth,
      alerts,
      recentPayments,
      activity,
    });
  })
);

module.exports = router;
