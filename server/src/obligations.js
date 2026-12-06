// Weekly obligations and payment allocation.
// Every change to money runs in a transaction that locks the rider row first, so two
// payments or two generation runs for the same rider cannot interleave.
const pool = require('./db');
const { withTransaction } = pool;
const config = require('./config');
const { localDate } = require('./dates');
const { chargeableWeeks, planAllocations } = require('./ledger');

const today = () => localDate(new Date(), config.tzOffsetHours);

async function lockRider(conn, riderId) {
  const [rows] = await conn.query('SELECT id FROM riders WHERE id = ? FOR UPDATE', [riderId]);
  return rows.length > 0;
}

// Unpaid obligations for a rider, oldest first.
async function openObligations(conn, riderId) {
  const [rows] = await conn.query(
    `SELECT o.id, o.week_start, o.due_date, o.amount - COALESCE(SUM(a.amount), 0) AS owed
     FROM weekly_obligations o
     LEFT JOIN payment_allocations a ON a.obligation_id = o.id
     WHERE o.rider_id = ?
     GROUP BY o.id
     HAVING owed > 0
     ORDER BY o.week_start, o.id`,
    [riderId]
  );
  return rows.map((r) => ({ id: r.id, week_start: r.week_start, due_date: r.due_date, owed: Number(r.owed) }));
}

// Payments that still have money not applied to any obligation, oldest first.
async function paymentsWithCredit(conn, riderId) {
  const [rows] = await conn.query(
    `SELECT p.id, p.amount - COALESCE(SUM(pa.amount), 0) AS leftover
     FROM payments p
     LEFT JOIN payment_allocations pa ON pa.payment_id = p.id
     WHERE p.rider_id = ?
     GROUP BY p.id
     HAVING leftover > 0
     ORDER BY p.paid_on, p.id`,
    [riderId]
  );
  return rows.map((r) => ({ id: r.id, leftover: Number(r.leftover) }));
}

// Applies unallocated payment money to the oldest open obligations. Returns the amount applied.
// Must run inside a transaction that holds the rider lock.
async function allocateCredit(conn, riderId) {
  const open = await openObligations(conn, riderId);
  if (open.length === 0) return 0;
  const credits = await paymentsWithCredit(conn, riderId);
  let total = 0;
  for (const p of credits) {
    for (const step of planAllocations(open, p.leftover)) {
      await conn.query(
        'INSERT INTO payment_allocations (payment_id, obligation_id, amount) VALUES (?, ?, ?)',
        [p.id, step.obligation_id, step.amount]
      );
      open.find((o) => o.id === step.obligation_id).owed -= step.amount;
      total += step.amount;
    }
  }
  return total;
}

// Total charged minus total paid. Positive means the rider owes money. Negative means credit.
async function riderBalance(conn, riderId) {
  const [[row]] = await conn.query(
    `SELECT (SELECT COALESCE(SUM(amount), 0) FROM weekly_obligations WHERE rider_id = ?)
          - (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE rider_id = ?) AS balance`,
    [riderId, riderId]
  );
  return Number(row.balance);
}

// Creates missing weekly obligations for riders whose status is active.
// Suspended or inactive riders stop accruing new charges; existing arrears remain.
// Safe to run repeatedly: (rider_id, week_start) is unique, so a week is never charged twice.
// Returns the number of obligations created.
async function generateObligations({ riderId } = {}) {
  const [riders] = await pool.query(
    `SELECT DISTINCT r.id
     FROM riders r JOIN assignments a ON a.rider_id = r.id
     WHERE r.status = 'active' ${riderId ? 'AND r.id = ?' : ''}`,
    riderId ? [riderId] : []
  );

  let created = 0;
  for (const { id } of riders) {
    created += await withTransaction(async (conn) => {
      if (!(await lockRider(conn, id))) return 0;
      const [assignments] = await conn.query(
        'SELECT id, start_date, end_date, weekly_rate FROM assignments WHERE rider_id = ?',
        [id]
      );
      let n = 0;
      for (const a of assignments) {
        for (const week of chargeableWeeks(a.start_date, a.end_date, today())) {
          // Due date is the Monday that starts the week.
          const [res] = await conn.query(
            `INSERT IGNORE INTO weekly_obligations (assignment_id, rider_id, week_start, due_date, amount)
             VALUES (?, ?, ?, ?, ?)`,
            [a.id, id, week, week, a.weekly_rate]
          );
          n += res.affectedRows;
        }
      }
      if (n > 0) await allocateCredit(conn, id);
      return n;
    });
  }
  return created;
}

module.exports = {
  generateObligations,
  openObligations,
  allocateCredit,
  riderBalance,
  lockRider,
};
