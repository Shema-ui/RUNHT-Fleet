// Input checks for request bodies. Each function returns a clean value or throws a ValidationError
// with a message written for the user.
const { ValidationError } = require('./http');
const { isValidYmd } = require('./dates');

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

function requiredText(v, label, max = 200) {
  const s = str(v);
  if (!s) throw new ValidationError(`${label} is required.`);
  if (s.length > max) throw new ValidationError(`${label} must be ${max} characters or fewer.`);
  return s;
}

function optionalText(v, label, max = 200) {
  const s = str(v);
  if (s.length > max) throw new ValidationError(`${label} must be ${max} characters or fewer.`);
  return s || null;
}

function optionalDate(v, label) {
  const s = str(v);
  if (!s) return null;
  if (!isValidYmd(s)) throw new ValidationError(`${label} must be a valid date (YYYY-MM-DD).`);
  return s;
}

function requiredDate(v, label) {
  const d = optionalDate(v, label);
  if (!d) throw new ValidationError(`${label} is required.`);
  return d;
}

function whole(v, label, min, max) {
  const n = Number(str(v));
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
}

function optionalWhole(v, label, min, max) {
  if (str(v) === '') return null;
  return whole(v, label, min, max);
}

const money = (v, label = 'Amount') => whole(v, label, 1, 10000000);

function oneOf(v, list, label) {
  if (!list.includes(v)) throw new ValidationError(`${label} is not valid.`);
  return v;
}

module.exports = {
  str,
  requiredText,
  optionalText,
  optionalDate,
  requiredDate,
  whole,
  optionalWhole,
  money,
  oneOf,
};
