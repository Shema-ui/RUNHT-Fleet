const jwt = require('jsonwebtoken');
const config = require('./config');
const pool = require('./db');

function signToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtSecret, { algorithm: 'HS256', expiresIn: config.jwtTtl });
}

// Requires a valid token for an active user. Sets req.user to { id, name, email, role }.
// The role is read from the database on every request, so a demoted or disabled user loses access at once.
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return res.status(401).json({ message: 'Please sign in.' });

  let payload;
  try {
    payload = jwt.verify(header.slice(7), config.jwtSecret, { algorithms: ['HS256'] });
  } catch (_) {
    return res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
  }

  try {
    const [rows] = await pool.query('SELECT id, name, email, role, active FROM users WHERE id = ?', [payload.sub]);
    const user = rows[0];
    if (!user || !user.active) return res.status(401).json({ message: 'Please sign in.' });
    req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Your account does not have permission for this action.' });
    }
    next();
  };
}

module.exports = { signToken, requireAuth, requireRole };
