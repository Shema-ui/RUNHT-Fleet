// Pure business rules: which weeks a rider is charged and how a payment is applied.
// No database access here, so these rules can be unit tested on their own.
const { mondayOf, addDays } = require('./dates');

// A rider is charged for every week from the Monday of the start date up to the current
// week. If the assignment has ended, charging stops at the week containing the end date.
// The whole week of the start date is charged.
function chargeableWeeks(startYmd, endYmd, todayYmd) {
  const first = mondayOf(startYmd);
  let last = mondayOf(todayYmd);
  if (endYmd) {
    const endWeek = mondayOf(endYmd);
    if (endWeek < last) last = endWeek;
  }
  const weeks = [];
  for (let w = first; w <= last; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

// open: [{ id, owed }], oldest first. available: money from one payment not yet applied.
// Returns [{ obligation_id, amount }]. The oldest obligations are cleared first (FIFO).
function planAllocations(open, available) {
  let left = Math.max(0, Math.floor(Number(available) || 0));
  const plan = [];
  for (const o of open) {
    if (left <= 0) break;
    const owed = Math.max(0, Math.floor(Number(o.owed) || 0));
    if (owed === 0) continue;
    const take = Math.min(owed, left);
    plan.push({ obligation_id: o.id, amount: take });
    left -= take;
  }
  return plan;
}

module.exports = { chargeableWeeks, planAllocations };
