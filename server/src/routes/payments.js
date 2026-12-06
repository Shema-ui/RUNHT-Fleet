const express = require('express');
const pool = require('../db');
const { withTransaction } = pool;
const config = require('../config');
const { requireRole } = require('../auth');
const { audit } = require('../audit');
const { wrap, ValidationError } = require('../http');
const v = require('../validate');
const { lockRider, allocateCredit, riderBalance, openObligations } = require('../obligations');
const { localDate, mondayOf, addDays } = require('../dates');

const router = express.Router();
const recorder = requireRole('super_admin', 'admin', 'operator');
const METHODS = ['mtn_momo', 'airtel_money', 'cash', 'bank'];
const METHOD_LABELS = {
  mtn_momo: 'MTN Mobile Money',
  airtel_money: 'Airtel Money',
  cash: 'Cash',
  bank: 'Bank transfer',
};
const REFERENCE_REQUIRED = ['mtn_momo', 'airtel_money', 'bank'];
const today = () => localDate(new Date(), config.tzOffsetHours);

router.get(
  '/',
  wrap(async (req, res) => {
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.rider_id) {
      where += ' AND p.rider_id = ?';
      params.push(v.whole(req.query.rider_id, 'Rider', 1, 2147483647));
    }
    if (req.query.from) {
      where += ' AND p.paid_on >= ?';
      params.push(v.requiredDate(req.query.from, 'From date'));
    }
    if (req.query.to) {
      where += ' AND p.paid_on <= ?';
      params.push(v.requiredDate(req.query.to, 'To date'));
    }
    const [rows] = await pool.query(
      `SELECT p.id, p.rider_id, r.full_name, p.amount, p.paid_on, p.method, p.reference, p.notes,
              p.created_at, u.name AS recorded_by
       FROM payments p
       JOIN riders r ON r.id = p.rider_id
       JOIN users u ON u.id = p.recorded_by
       ${where}
       ORDER BY p.paid_on DESC, p.id DESC
       LIMIT 300`,
      params
    );
    res.json({ payments: rows });
  })
);

// Unpaid weeks and balance for one rider. Used by the payment form.
router.get(
  '/open/:riderId',
  wrap(async (req, res) => {
    const riderId = v.whole(req.params.riderId, 'Rider', 1, 2147483647);
    res.json({
      open: await openObligations(pool, riderId),
      balance: await riderBalance(pool, riderId),
    });
  })
);

// Weekly collection report for the Monday-to-Sunday week containing week_start (default: this week).
router.get(
  '/weekly',
  wrap(async (req, res) => {
    const weekStart = req.query.week_start
      ? mondayOf(v.requiredDate(req.query.week_start, 'Week date'))
      : mondayOf(today());
    const weekEnd = addDays(weekStart, 6);
    const [rows] = await pool.query(
      `SELECT o.id, o.rider_id, r.full_name, o.amount, o.due_date, COALESCE(SUM(pa.amount), 0) AS paid
       FROM weekly_obligations o
       JOIN riders r ON r.id = o.rider_id
       LEFT JOIN payment_allocations pa ON pa.obligation_id = o.id
       WHERE o.week_start = ?
       GROUP BY o.id
       ORDER BY r.full_name`,
      [weekStart]
    );
    const [[received]] = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) AS amount FROM payments WHERE paid_on BETWEEN ? AND ?',
      [weekStart, weekEnd]
    );
    const now = today();
    const lines = rows.map((r) => {
      const expected = Number(r.amount);
      const paid = Number(r.paid);
      let status = 'unpaid';
      if (paid >= expected) status = 'paid';
      else if (paid > 0) status = 'partial';
      if (status !== 'paid' && r.due_date < now) status = 'overdue';
      return {
        obligation_id: r.id,
        rider_id: r.rider_id,
        rider: r.full_name,
        expected,
        paid,
        outstanding: expected - paid,
        due_date: r.due_date,
        status,
      };
    });
    const totals = lines.reduce(
      (t, l) => ({ expected: t.expected + l.expected, paid: t.paid + l.paid, outstanding: t.outstanding + l.outstanding }),
      { expected: 0, paid: 0, outstanding: 0 }
    );
    res.json({
      week_start: weekStart,
      week_end: weekEnd,
      lines,
      totals,
      received_in_week: Number(received.amount),
    });
  })
);

// Records a payment and applies it to the oldest unpaid weeks. Anything left over is kept as credit.
// Duplicate mobile money or bank references are rejected by a unique key.
router.post(
  '/',
  recorder,
  wrap(async (req, res) => {
    const body = req.body || {};
    const riderId = v.whole(body.rider_id, 'Rider', 1, 2147483647);
    const amount = v.money(body.amount, 'Amount');
    const paidOn = v.optionalDate(body.paid_on, 'Payment date') || today();
    const method = v.oneOf(v.str(body.method), METHODS, 'Payment method');
    const reference = v.optionalText(body.reference, 'Transaction reference', 80);
    const notes = v.optionalText(body.notes, 'Notes', 255);

    if (REFERENCE_REQUIRED.includes(method) && !reference) {
      throw new ValidationError('Enter the transaction reference from the mobile money message or bank statement.');
    }
    if (paidOn > today()) throw new ValidationError('The payment date cannot be in the future.');

    let result;
    try {
      result = await withTransaction(async (conn) => {
        if (!(await lockRider(conn, riderId))) throw new ValidationError('Rider not found.', 404);
        const [ins] = await conn.query(
          `INSERT INTO payments (rider_id, amount, paid_on, method, reference, notes, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [riderId, amount, paidOn, method, reference, notes, req.user.id]
        );
        const applied = await allocateCredit(conn, riderId);
        await audit(conn, req.user.id, 'payment_recorded', 'payment', ins.insertId, {
          rider_id: riderId,
          amount,
          method,
          reference,
          paid_on: paidOn,
          applied_to_weeks: applied,
        });
        return { id: ins.insertId, applied, balance: await riderBalance(conn, riderId) };
      });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY' && String(err.sqlMessage || '').includes('uq_payment_ref')) {
        throw new ValidationError(
          'This transaction reference has already been recorded. Check for a duplicate before saving again.',
          409
        );
      }
      throw err;
    }
    res.status(201).json(result);
  })
);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const money = (n) => `RWF ${Number(n || 0).toLocaleString('en-US')}`;

function receiptHtml(d) {
  const weeks = d.allocations.length
    ? d.allocations.map((a) => `<tr><td>Week of ${esc(a.week_start)}</td><td class="r">${money(a.amount)}</td></tr>`).join('')
    : '<tr><td colspan="2">Held as credit for future weeks</td></tr>';
  const balance = d.balance > 0
    ? `${money(d.balance)} owed`
    : d.balance < 0 ? `${money(-d.balance)} credit` : 'Nothing owed';
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Receipt ${esc(d.number)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:32px auto;color:#111;padding:0 16px}
h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin:12px 0}
td{padding:6px 0;border-bottom:1px solid #ddd}.r{text-align:right}.big{font-weight:bold;font-size:18px}
</style></head>
<body>
<h1>${esc(d.business)}</h1>
<p>Payment receipt <strong>${esc(d.number)}</strong></p>
<p>Rider: <strong>${esc(d.rider)}</strong><br>Phone: ${esc(d.phone)}</p>
<table>
<tr><td>Date</td><td class="r">${esc(d.paid_on)}</td></tr>
<tr><td>Method</td><td class="r">${esc(METHOD_LABELS[d.method] || d.method)}</td></tr>
<tr><td>Transaction reference</td><td class="r">${esc(d.reference || '-')}</td></tr>
<tr><td class="big">Amount received</td><td class="r big">${money(d.amount)}</td></tr>
</table>
<h3>Applied to weekly payments</h3>
<table>${weeks}</table>
<p>Balance now: <strong>${esc(balance)}</strong></p>
<p style="color:#555;font-size:12px">Recorded by ${esc(d.recorded_by)} on ${esc(d.created_at)}. Use Print to save this receipt as PDF.</p>
</body></html>`;
}

// Printable receipt. Returned as HTML so the browser can print or save it as PDF.
router.get(
  '/:id/receipt',
  wrap(async (req, res) => {
    const [[p]] = await pool.query(
      `SELECT p.id, p.rider_id, p.amount, p.paid_on, p.method, p.reference, p.created_at,
              r.full_name, r.phone, u.name AS recorded_by
       FROM payments p
       JOIN riders r ON r.id = p.rider_id
       JOIN users u ON u.id = p.recorded_by
       WHERE p.id = ?`,
      [req.params.id]
    );
    if (!p) throw new ValidationError('Payment not found.', 404);
    const [allocations] = await pool.query(
      `SELECT o.week_start, pa.amount
       FROM payment_allocations pa
       JOIN weekly_obligations o ON o.id = pa.obligation_id
       WHERE pa.payment_id = ?
       ORDER BY o.week_start`,
      [p.id]
    );
    const html = receiptHtml({
      business: config.businessName,
      number: `RCP-${String(p.id).padStart(6, '0')}`,
      rider: p.full_name,
      phone: p.phone,
      paid_on: p.paid_on,
      method: p.method,
      reference: p.reference,
      amount: Number(p.amount),
      allocations: allocations.map((a) => ({ week_start: a.week_start, amount: Number(a.amount) })),
      balance: await riderBalance(pool, p.rider_id),
      recorded_by: p.recorded_by,
      created_at: p.created_at,
    });
    // This page only needs styles, so the CSP is set to allow them and nothing else.
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.type('html').send(html);
  })
);

module.exports = router;
