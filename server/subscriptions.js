const crypto = require('crypto');
const router = require('express').Router();
const Razorpay = require('razorpay');
const db = require('./db');
const { authMiddleware, adminMiddleware } = require('./auth');
const { expireMemberships, hasPremiumAccess } = require('./membership');

const settingRules = {
  trial_enabled: { min: 0, max: 1 },
  trial_days: { min: 1, max: 90 },
  trial_eligibility_days: { min: 1, max: 365 },
  free_writing_book_limit: { min: 1, max: 100 },
  free_writing_chapter_limit: { min: 1, max: 500 },
};

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''), 'utf8');
  const rightBuffer = Buffer.from(String(right || ''), 'utf8');
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function getRazorpay() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return { keyId, client: new Razorpay({ key_id: keyId, key_secret: keySecret }) };
}

function mysqlUtcDate(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

async function captureOrder(orderId, paymentId, amount, currency) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [transactions] = await connection.execute(
      `SELECT * FROM payment_transactions
       WHERE provider_order_id = ? FOR UPDATE`,
      [orderId]
    );
    const transaction = transactions[0];
    if (!transaction) {
      await connection.rollback();
      return false;
    }
    if (transaction.status === 'captured') {
      await connection.commit();
      return true;
    }
    if (transaction.status !== 'pending'
      || Math.round(Number(transaction.amount) * 100) !== Number(amount)
      || transaction.currency !== currency) {
      await connection.rollback();
      return false;
    }
    await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [transaction.user_id]);
    const [active] = await connection.execute(
      `SELECT MAX(ends_at) AS last_end FROM user_subscriptions
       WHERE user_id = ? AND status = 'active' AND ends_at > UTC_TIMESTAMP()`,
      [transaction.user_id]
    );
    const now = new Date();
    const lastEnd = active[0]?.last_end ? new Date(active[0].last_end) : now;
    const startedAt = lastEnd > now ? lastEnd : now;
    const durationDays = transaction.plan_code === 'annual' ? 365 : 30;
    const endsAt = new Date(startedAt.getTime() + durationDays * 24 * 60 * 60 * 1000);
    await connection.execute(
      `UPDATE payment_transactions
       SET status = 'captured', provider_payment_id = ?, paid_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [paymentId, transaction.id]
    );
    const [subscription] = await connection.execute(
      `INSERT INTO user_subscriptions (user_id, plan_code, status, started_at, ends_at)
       VALUES (?, ?, 'active', ?, ?)`,
      [transaction.user_id, transaction.plan_code, mysqlUtcDate(startedAt), mysqlUtcDate(endsAt)]
    );
    await connection.execute(
      'UPDATE user_subscriptions SET payment_transaction_id = ? WHERE id = ?',
      [transaction.id, subscription.insertId]
    );
    await connection.commit();
    return true;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function webhookHandler(req, res) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.get('x-razorpay-signature');
  if (!secret || !Buffer.isBuffer(req.body) || !signature) {
    return res.status(400).json({ error: 'Webhook signature configuration is missing' });
  }
  const expected = crypto.createHmac('sha256', secret).update(req.body).digest('hex');
  if (!safeEqual(signature, expected))
    return res.status(400).json({ error: 'Webhook signature is invalid' });
  try {
    const event = JSON.parse(req.body.toString('utf8'));
    if (event.event === 'payment.captured') {
      const payment = event.payload?.payment?.entity;
      if (!payment?.order_id || !payment?.id) return res.status(400).json({ error: 'Payment event is incomplete' });
      const captured = await captureOrder(payment.order_id, payment.id, payment.amount, payment.currency);
      if (!captured) return res.status(400).json({ error: 'Payment does not match a pending order' });
    } else if (event.event === 'payment.failed') {
      const payment = event.payload?.payment?.entity;
      if (payment?.order_id) {
        await db.execute(
          `UPDATE payment_transactions SET status = 'failed'
           WHERE provider_order_id = ? AND status = 'pending'`,
          [payment.order_id]
        );
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not process payment webhook' });
  }
}

router.get('/plans', async (_req, res) => {
  try {
    const [plans] = await db.query(
      `SELECT plan_code, name, price, currency, duration_days, enabled
       FROM subscription_plans ORDER BY FIELD(plan_code, 'free', 'monthly', 'annual')`
    );
    const [settings] = await db.query(
      `SELECT setting_key, setting_value FROM platform_settings
       WHERE setting_key IN ('trial_enabled', 'trial_days')`
    );
    const settingMap = Object.fromEntries(settings.map(row => [row.setting_key, row.setting_value]));
    res.json({
      plans,
      trial_enabled: settingMap.trial_enabled === '1',
      trial_days: Number(settingMap.trial_days || 30),
      checkout_enabled: Boolean(getRazorpay()),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load subscription plans' });
  }
});

router.get('/me', authMiddleware, async (req, res) => {
  try {
    await expireMemberships();
    const [[userRows], [plans], [subscriptions], [trials], [payments], [settings]] = await Promise.all([
      db.execute('SELECT email, created_at FROM users WHERE id = ?', [req.user.id]),
      db.query(`SELECT plan_code, name, price, currency, duration_days, enabled
        FROM subscription_plans ORDER BY FIELD(plan_code, 'free', 'monthly', 'annual')`),
      db.execute(
        `SELECT id, plan_code, status, started_at, ends_at, cancelled_at
         FROM user_subscriptions WHERE user_id = ?
         ORDER BY ends_at DESC, id DESC LIMIT 10`,
        [req.user.id]
      ),
      db.execute(
        `SELECT id, status, started_at, expires_at, duration_days
         FROM trial_records WHERE user_id = ? LIMIT 1`,
        [req.user.id]
      ),
      db.execute(
        `SELECT id, plan_code, amount, currency, status, created_at, paid_at
         FROM payment_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
        [req.user.id]
      ),
      db.query(
        `SELECT setting_key, setting_value FROM platform_settings
         WHERE setting_key IN (
           'trial_enabled', 'trial_days', 'trial_eligibility_days',
           'free_writing_book_limit', 'free_writing_chapter_limit'
         )`
      ),
    ]);
    if (!userRows[0]) return res.status(404).json({ error: 'User not found' });
    const settingMap = Object.fromEntries(settings.map(row => [row.setting_key, row.setting_value]));
    const trial = trials[0] || null;
    let notifications = [];
    if (trial?.status === 'active') {
      const remaining = Math.ceil((new Date(trial.expires_at).getTime() - Date.now()) / 86400000);
      if (remaining > 0 && remaining <= 3) {
        await db.execute(
          `INSERT IGNORE INTO in_app_notifications
            (user_id, notification_type, dedupe_key, message)
           VALUES (?, 'trial_expiring', ?, ?)`,
          [req.user.id, `trial-expiring-${trial.id}`,
            `Your KitabGhar Premium trial ends in ${remaining} day${remaining === 1 ? '' : 's'}. No payment will be taken automatically.`]
        );
      }
    }
    [notifications] = await db.execute(
      `SELECT id, notification_type, message, created_at, read_at
       FROM in_app_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      [req.user.id]
    );
    const currentSubscription = subscriptions.find(subscription =>
      subscription.status === 'active' && new Date(subscription.ends_at) > new Date()
    ) || null;
    const activeTrial = trial?.status === 'active' && new Date(trial.expires_at) > new Date() ? trial : null;
    res.json({
      plan: currentSubscription?.plan_code || (activeTrial ? 'trial' : 'free'),
      subscription: currentSubscription,
      trial: activeTrial || trial,
      trial_available: Boolean(
        settingMap.trial_enabled === '1'
        && userRows[0].created_at
        && (Date.now() - new Date(userRows[0].created_at).getTime()) <= Number(settingMap.trial_eligibility_days || 30) * 86400000
        && !trial
        && subscriptions.length === 0
      ),
      trial_days: Number(settingMap.trial_days || 30),
      free_writing_book_limit: Number(settingMap.free_writing_book_limit || 5),
      free_writing_chapter_limit: Number(settingMap.free_writing_chapter_limit || 20),
      plans,
      subscriptions,
      notifications,
      payments,
      has_premium_access: await hasPremiumAccess(req.user.id),
      checkout_enabled: Boolean(getRazorpay()),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load subscription details' });
  }
});

router.post('/trial', authMiddleware, async (req, res) => {
  try {
    await expireMemberships();
    const [[users], [settings], [existingTrials], [subscriptions]] = await Promise.all([
      db.execute('SELECT email, created_at FROM users WHERE id = ?', [req.user.id]),
      db.query(
        `SELECT setting_key, setting_value FROM platform_settings
         WHERE setting_key IN ('trial_enabled', 'trial_days', 'trial_eligibility_days')`
      ),
      db.execute('SELECT id FROM trial_records WHERE user_id = ?', [req.user.id]),
      db.execute('SELECT id FROM user_subscriptions WHERE user_id = ? LIMIT 1', [req.user.id]),
    ]);
    if (!users[0]) return res.status(404).json({ error: 'User not found' });
    const config = Object.fromEntries(settings.map(row => [row.setting_key, row.setting_value]));
    if (config.trial_enabled !== '1')
      return res.status(403).json({ error: 'The free trial is currently unavailable' });
    if (!users[0].created_at
      || Date.now() - new Date(users[0].created_at).getTime() > Number(config.trial_eligibility_days || 30) * 86400000)
      return res.status(403).json({ error: 'Only newly registered accounts are eligible for this trial' });
    if (existingTrials.length || subscriptions.length)
      return res.status(409).json({ error: 'This account is not eligible for another free trial' });
    const days = Number(config.trial_days || 30);
    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + days * 86400000);
    await db.execute(
      `INSERT INTO trial_records (user_id, email_snapshot, status, started_at, expires_at, duration_days)
       VALUES (?, ?, 'active', ?, ?, ?)`,
      [req.user.id, users[0].email, mysqlUtcDate(startsAt), mysqlUtcDate(expiresAt), days]
    );
    res.status(201).json({ message: `Your ${days}-day Premium trial is active`, expires_at: mysqlUtcDate(expiresAt) });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'This account has already used its free trial' });
    console.error(err);
    res.status(500).json({ error: 'Could not start the free trial' });
  }
});

router.post('/orders', authMiddleware, async (req, res) => {
  const planCode = req.body?.plan_code;
  if (!['monthly', 'annual'].includes(planCode))
    return res.status(400).json({ error: 'Choose a valid Premium plan' });
  const razorpay = getRazorpay();
  if (!razorpay) return res.status(503).json({ error: 'Razorpay checkout is not configured yet' });
  try {
    const [plans] = await db.execute(
      `SELECT plan_code, price, currency, duration_days
       FROM subscription_plans WHERE plan_code = ? AND enabled = 1`,
      [planCode]
    );
    const plan = plans[0];
    if (!plan || Number(plan.price) <= 0)
      return res.status(409).json({ error: 'This plan is not available for purchase yet' });
    if (plan.currency !== 'INR')
      return res.status(409).json({ error: 'Razorpay checkout is configured for INR plans only' });
    const amount = Math.round(Number(plan.price) * 100);
    if (!Number.isSafeInteger(amount) || amount < 100)
      return res.status(400).json({ error: 'The configured plan price is invalid' });
    const order = await razorpay.client.orders.create({
      amount,
      currency: plan.currency,
      receipt: `kg-${req.user.id}-${Date.now()}`,
      notes: { user_id: String(req.user.id), plan_code: planCode },
    });
    await db.execute(
      `INSERT INTO payment_transactions
        (user_id, plan_code, provider_order_id, amount, currency, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [req.user.id, planCode, order.id, Number(plan.price), plan.currency]
    );
    res.status(201).json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: razorpay.keyId,
      plan_code: planCode,
    });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'Could not create a Razorpay order' });
  }
});

router.post('/verify', authMiddleware, async (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  const razorpay = getRazorpay();
  if (!razorpay) return res.status(503).json({ error: 'Razorpay checkout is not configured yet' });
  if (![orderId, paymentId, signature].every(value => typeof value === 'string' && value.length > 0))
    return res.status(400).json({ error: 'Payment verification details are incomplete' });
  try {
    const [rows] = await db.execute(
      `SELECT amount, currency FROM payment_transactions
       WHERE provider_order_id = ? AND user_id = ?`,
      [orderId, req.user.id]
    );
    const transaction = rows[0];
    if (!transaction) return res.status(404).json({ error: 'Payment order was not found' });
    const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`).digest('hex');
    if (!safeEqual(signature, expected))
      return res.status(400).json({ error: 'Payment signature is invalid' });
    const payment = await razorpay.client.payments.fetch(paymentId);
    if (payment.order_id !== orderId || payment.status !== 'captured'
      || Number(payment.amount) !== Math.round(Number(transaction.amount) * 100)
      || payment.currency !== transaction.currency)
      return res.status(400).json({ error: 'The payment is not captured or does not match this order' });
    const captured = await captureOrder(orderId, paymentId, payment.amount, payment.currency);
    if (!captured) return res.status(409).json({ error: 'This payment order cannot be applied' });
    res.json({ message: 'Premium activated. Thank you!', subscription: await getCurrentSubscription(req.user.id) });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'Could not verify this payment' });
  }
});

async function getCurrentSubscription(userId) {
  const [rows] = await db.execute(
    `SELECT id, plan_code, status, started_at, ends_at
     FROM user_subscriptions
     WHERE user_id = ? AND status = 'active' AND ends_at > UTC_TIMESTAMP()
     ORDER BY ends_at DESC LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

router.post('/cancel', authMiddleware, async (req, res) => {
  try {
    const [subscriptions] = await db.execute(
      `UPDATE user_subscriptions SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP()
       WHERE user_id = ? AND status = 'active' AND ends_at > UTC_TIMESTAMP()`,
      [req.user.id]
    );
    const [trials] = await db.execute(
      `UPDATE trial_records SET status = 'cancelled'
       WHERE user_id = ? AND status = 'active' AND expires_at > UTC_TIMESTAMP()`,
      [req.user.id]
    );
    if (!subscriptions.affectedRows && !trials.affectedRows)
      return res.status(404).json({ error: 'There is no active Premium access to cancel' });
    res.json({ message: 'Premium access has been deactivated. No future payment will be taken.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not cancel Premium access' });
  }
});

router.put('/me/notifications/:notificationId/read', authMiddleware, async (req, res) => {
  try {
    const [result] = await db.execute(
      `UPDATE in_app_notifications SET read_at = UTC_TIMESTAMP()
       WHERE id = ? AND user_id = ? AND read_at IS NULL`,
      [req.params.notificationId, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Unread notification not found' });
    res.json({ message: 'Notification marked as read' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update notification' });
  }
});

router.get('/admin/overview', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [[plans], [settings], [subscriptions], [trials], [payments]] = await Promise.all([
      db.query(`SELECT plan_code, name, price, currency, duration_days, enabled
        FROM subscription_plans ORDER BY FIELD(plan_code, 'free', 'monthly', 'annual')`),
      db.query('SELECT setting_key, setting_value FROM platform_settings'),
      db.query(
        `SELECT s.id, s.user_id, u.name AS user_name, u.email, s.plan_code,
          s.status, s.started_at, s.ends_at, s.cancelled_at
         FROM user_subscriptions s JOIN users u ON u.id = s.user_id
         ORDER BY s.created_at DESC LIMIT 100`
      ),
      db.query(
        `SELECT t.id, t.user_id, u.name AS user_name, u.email, t.status,
          t.started_at, t.expires_at, t.duration_days
         FROM trial_records t JOIN users u ON u.id = t.user_id
         ORDER BY t.created_at DESC LIMIT 100`
      ),
      db.query(
        `SELECT p.id, p.user_id, u.name AS user_name, u.email, p.plan_code,
          p.provider_order_id, p.provider_payment_id, p.amount, p.currency,
          p.status, p.created_at, p.paid_at
         FROM payment_transactions p JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC LIMIT 100`
      ),
    ]);
    res.json({ plans, settings: Object.fromEntries(settings.map(row => [row.setting_key, row.setting_value])), subscriptions, trials, payments });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load subscription administration' });
  }
});

router.put('/admin/plans/:planCode', authMiddleware, adminMiddleware, async (req, res) => {
  const planCode = req.params.planCode;
  const price = req.body?.price === '' || req.body?.price == null ? null : Number(req.body.price);
  const enabled = req.body?.enabled === true || req.body?.enabled === 1 || req.body?.enabled === '1';
  if (!['monthly', 'annual'].includes(planCode))
    return res.status(400).json({ error: 'Only paid plan prices can be configured' });
  if (price !== null && (!Number.isFinite(price) || price < 1 || price > 1000000))
    return res.status(400).json({ error: 'Price must be between ₹1 and ₹10,00,000, or blank to disable checkout' });
  try {
    const [result] = await db.execute(
      'UPDATE subscription_plans SET price = ?, enabled = ?, currency = ? WHERE plan_code = ?',
      [price, enabled ? 1 : 0, 'INR', planCode]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Subscription plan not found' });
    res.json({ message: 'Subscription plan updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update subscription plan' });
  }
});

router.put('/admin/settings', authMiddleware, adminMiddleware, async (req, res) => {
  const updates = req.body || {};
  const entries = Object.entries(updates);
  if (!entries.length || entries.some(([key, value]) =>
    !settingRules[key] || !Number.isInteger(Number(value))
    || Number(value) < settingRules[key].min || Number(value) > settingRules[key].max)) {
    return res.status(400).json({ error: 'One or more settings are invalid' });
  }
  try {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      for (const [key, value] of entries) {
        await connection.execute(
          `INSERT INTO platform_settings (setting_key, setting_value) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
          [key, String(Number(value))]
        );
      }
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
    res.json({ message: 'Subscription settings saved' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save subscription settings' });
  }
});

module.exports = { router, webhookHandler };
