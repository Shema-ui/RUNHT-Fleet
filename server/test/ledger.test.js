const test = require('node:test');
const assert = require('node:assert/strict');
const { chargeableWeeks, planAllocations } = require('../src/ledger');
const { mondayOf, addDays, localDate, isValidYmd } = require('../src/dates');

test('mondayOf returns the Monday of the week', () => {
  assert.equal(mondayOf('2026-12-04'), '2026-11-30'); // Friday
  assert.equal(mondayOf('2026-11-30'), '2026-11-30'); // Monday
  assert.equal(mondayOf('2026-12-06'), '2026-11-30'); // Sunday
});

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-11-30', 7), '2026-12-07');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('isValidYmd rejects impossible dates', () => {
  assert.equal(isValidYmd('2026-02-30'), false);
  assert.equal(isValidYmd('2026-02-28'), true);
  assert.equal(isValidYmd('04/12/2026'), false);
});

test('localDate applies the Rwanda offset', () => {
  // 23:30 UTC on 4 Dec is 01:30 on 5 Dec in Kigali (UTC+2)
  assert.equal(localDate(new Date('2026-12-04T23:30:00Z'), 2), '2026-12-05');
});

test('chargeableWeeks: a Wednesday start is charged for that whole week', () => {
  assert.deepEqual(chargeableWeeks('2026-12-02', null, '2026-12-09'), ['2026-11-30', '2026-12-07']);
});

test('chargeableWeeks stops at the week of the end date', () => {
  assert.deepEqual(chargeableWeeks('2026-11-30', '2026-12-03', '2026-12-20'), ['2026-11-30']);
});

test('chargeableWeeks is empty when the start is in the future', () => {
  assert.deepEqual(chargeableWeeks('2026-12-14', null, '2026-12-09'), []);
});

test('planAllocations clears the oldest obligations first and reports the remainder', () => {
  const open = [{ id: 1, owed: 35000 }, { id: 2, owed: 35000 }];
  assert.deepEqual(planAllocations(open, 50000), [
    { obligation_id: 1, amount: 35000 },
    { obligation_id: 2, amount: 15000 },
  ]);
});

test('planAllocations never applies more than is available', () => {
  assert.deepEqual(planAllocations([{ id: 1, owed: 35000 }], 10000), [{ obligation_id: 1, amount: 10000 }]);
});

test('planAllocations returns nothing when no obligations are open', () => {
  assert.deepEqual(planAllocations([], 35000), []);
});

test('planAllocations skips settled obligations', () => {
  assert.deepEqual(planAllocations([{ id: 1, owed: 0 }, { id: 2, owed: 35000 }], 35000), [
    { obligation_id: 2, amount: 35000 },
  ]);
});
