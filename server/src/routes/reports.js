// Monthly profit and loss, and a per-motorcycle breakdown. CSV output opens in Excel.
// PDF output is not built yet.
const express = require('express');
const pool = require('../db');
const config = require('../config');
const { wrap, ValidationError } = require('../http');
const v = require('../validate');
const { localDate, monthRange } = require('../dates');
const { toCsv } = require('../csv');

const router = express.Router();
const num = (x) => Number(x || 0);

router.get(
  '/monthly',
  wrap(async (req, res) => {
    const ym = v.str(req.query.month) || localDate(new Date(), config.tzOffsetHours).slice(0, 7);
    const range = monthRange(ym);
    if (!range) throw new ValidationError('Month must look like 2026-12.');
    const { start, end } = range;

    // Cash received in the month, from all payments.
    const [[cash]] = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS amount FROM payments WHERE paid_on BETWEEN ? AND ?',
      [start, end]
    );
    const [categories] = await pool.query(
      `SELECT category, COALESCE(SUM(amount), 0) AS amount
       FROM expenses WHERE expense_date BETWEEN ? AND ?
       GROUP BY category ORDER BY category`,
      [start, end]
    );
    const [[maint]] = await pool.query(
      'SELECT COALESCE(SUM(cost), 0) AS amount FROM maintenance_records WHERE service_date BETWEEN ? AND ?',
      [start, end]
    );
    // Per motorcycle: weekly charges with week start in the month, the part collected against them,
    // and the expenses and maintenance costs in the month.
    const [bikes] = await pool.query(
      `SELECT m.id, m.registration_no,
         (SELECT COALESCE(SUM(o.amount), 0) FROM weekly_obligations o JOIN assignments a ON a.id = o.assignment_id
           WHERE a.motorcycle_id = m.id AND o.week_start BETWEEN ? AND ?) AS charged,
         (SELECT COALESCE(SUM(pa.amount), 0) FROM payment_allocations pa
           JOIN weekly_obligations o ON o.id = pa.obligation_id JOIN assignments a ON a.id = o.assignment_id
           WHERE a.motorcycle_id = m.id AND o.week_start BETWEEN ? AND ?) AS collected,
         (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e
           WHERE e.motorcycle_id = m.id AND e.expense_date BETWEEN ? AND ?) AS expenses,
         (SELECT COALESCE(SUM(r.cost), 0) FROM maintenance_records r
           WHERE r.motorcycle_id = m.id AND r.service_date BETWEEN ? AND ?) AS maintenance
       FROM motorcycles m
       ORDER BY m.registration_no`,
      [start, end, start, end, start, end, start, end]
    );

    const revenue = num(cash.amount);
    const expensesTotal = categories.reduce((s, c) => s + num(c.amount), 0);
    const maintenanceTotal = num(maint.amount);
    const costs = expensesTotal + maintenanceTotal;
    const motorcycles = bikes.map((b) => {
      const expenses = num(b.expenses);
      const maintenance = num(b.maintenance);
      return {
        registration_no: b.registration_no,
        charged: num(b.charged),
        collected: num(b.collected),
        expenses,
        maintenance,
        net: num(b.collected) - expenses - maintenance,
      };
    });

    if (req.query.format === 'csv') {
      const rows = [
        ['Monthly report', ym],
        ['Period', start, end],
        ['Note', 'Motorcycle collected = payments applied to that motorcycle\'s charges for weeks starting in this month.'],
        [],
        ['Summary'],
        ['Cash received', revenue],
        ['Expenses', expensesTotal],
        ['Maintenance', maintenanceTotal],
        ['Net (cash received less costs)', revenue - costs],
        [],
        ['Expenses by category', 'Amount'],
        ...categories.map((c) => [c.category, num(c.amount)]),
        [],
        ['Motorcycle', 'Charged', 'Collected', 'Expenses', 'Maintenance', 'Net'],
        ...motorcycles.map((m) => [m.registration_no, m.charged, m.collected, m.expenses, m.maintenance, m.net]),
      ];
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="fleet-report-${ym}.csv"`);
      return res.send(toCsv(rows));
    }

    res.json({
      month: ym,
      start,
      end,
      revenue,
      expenses_by_category: categories.map((c) => ({ category: c.category, amount: num(c.amount) })),
      expenses_total: expensesTotal,
      maintenance_total: maintenanceTotal,
      costs,
      net: revenue - costs,
      motorcycles,
    });
  })
);

module.exports = router;
