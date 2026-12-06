// CSV output that opens cleanly in Excel and Google Sheets.

// Quotes a cell when needed. Text starting with = + - @ gets a leading apostrophe so a spreadsheet
// does not treat it as a formula (spreadsheet injection). Numbers are written as they are.
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// rows: array of arrays. A byte-order mark is added so Excel reads accented names correctly.
function toCsv(rows) {
  return `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

module.exports = { csvCell, toCsv };
