// Calendar-date helpers. Business dates are YYYY-MM-DD strings in Rwanda time.
// Weeks run Monday to Sunday. Plain string comparison works for YYYY-MM-DD.

function localDate(now = new Date(), offsetHours = 2) {
  return new Date(now.getTime() + offsetHours * 3600 * 1000).toISOString().slice(0, 10);
}

function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s ? d : null;
}

function isValidYmd(s) {
  return parseYmd(s) !== null;
}

function addDays(ymd, days) {
  const d = parseYmd(ymd);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The Monday on or before the given date.
function mondayOf(ymd) {
  const d = parseYmd(ymd);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7; // Monday = 0, Sunday = 6
  return addDays(ymd, -daysSinceMonday);
}

// First and last day of a month written as YYYY-MM. Returns null for anything else.
function monthRange(ym) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(ym || ''));
  if (!m) return null;
  const nextStart = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().slice(0, 10);
  return { start: `${ym}-01`, end: addDays(nextStart, -1) };
}

module.exports = { localDate, parseYmd, isValidYmd, addDays, mondayOf, monthRange };
