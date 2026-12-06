const pool = require('./db');

// Pass the transaction connection when the change is part of a transaction, so the audit row
// is saved or rolled back together with the change it describes.
async function audit(conn, userId, action, entity, entityId, details) {
  await (conn || pool).query(
    'INSERT INTO audit_log (user_id, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?)',
    [userId || null, action, entity, String(entityId), details ? JSON.stringify(details) : null]
  );
}

module.exports = { audit };
