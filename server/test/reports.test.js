const test = require('node:test');
const assert = require('node:assert/strict');
const { csvCell, toCsv } = require('../src/csv');
const { monthRange } = require('../src/dates');

test('csvCell leaves plain text and numbers alone', () => {
  assert.equal(csvCell('Fuel'), 'Fuel');
  assert.equal(csvCell(35000), '35000');
  assert.equal(csvCell(-5), '-5');
  assert.equal(csvCell(null), '');
});

test('csvCell quotes commas, line breaks and double quotes', () => {
  assert.equal(csvCell('Oil, filter'), '"Oil, filter"');
  assert.equal(csvCell('He said "hi"'), '"He said ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
});

test('csvCell neutralises spreadsheet formulas in text', () => {
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('+44'), "'+44");
  assert.equal(csvCell('-x'), "'-x");
  assert.equal(csvCell('@cmd'), "'@cmd");
});

test('toCsv writes a UTF-8 byte-order mark and CRLF line endings', () => {
  assert.equal(toCsv([['a', 1], ['b', 2]]), '﻿a,1\r\nb,2\r\n');
});

test('monthRange gives the first and last day of a month', () => {
  assert.deepEqual(monthRange('2026-12'), { start: '2026-12-01', end: '2026-12-31' });
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-02-28' });
  assert.deepEqual(monthRange('2028-02'), { start: '2028-02-01', end: '2028-02-29' });
});

test('monthRange rejects malformed months', () => {
  assert.equal(monthRange('2026-13'), null);
  assert.equal(monthRange('2026-00'), null);
  assert.equal(monthRange('Dec 2026'), null);
  assert.equal(monthRange(undefined), null);
});
