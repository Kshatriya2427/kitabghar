const db = require('./db');

async function expireMemberships() {
  await db.execute(
    `UPDATE user_subscriptions SET status = 'expired'
     WHERE status = 'active' AND ends_at <= UTC_TIMESTAMP()`
  );
  await db.execute(
    `UPDATE trial_records SET status = 'expired'
     WHERE status = 'active' AND expires_at <= UTC_TIMESTAMP()`
  );
}

async function hasPremiumAccess(userId, executor = db) {
  const [rows] = await executor.execute(
    `SELECT
      EXISTS(SELECT 1 FROM user_subscriptions
        WHERE user_id = ? AND status = 'active' AND ends_at > UTC_TIMESTAMP())
      OR EXISTS(SELECT 1 FROM trial_records
        WHERE user_id = ? AND status = 'active' AND expires_at > UTC_TIMESTAMP()) AS has_access`,
    [userId, userId]
  );
  return Boolean(rows[0]?.has_access);
}

module.exports = { expireMemberships, hasPremiumAccess };
