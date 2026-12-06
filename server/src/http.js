// Shared HTTP helpers: errors that are safe to show, and async error forwarding.

class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true; // the message is written for the user, so it may be shown
  }
}

// Express 4 does not catch rejected promises from async handlers. This forwards them to the error handler.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { ValidationError, wrap };
