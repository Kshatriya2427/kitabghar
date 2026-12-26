const router = require('express').Router();
const db = require('./db');
const { authMiddleware } = require('./auth');

const periods = ['daily', 'weekly', 'monthly'];
const badgeDefinitions = [
  { code: 'first-book', name: 'First Finish', description: 'Complete your first book.', count: 1 },
  { code: 'five-books', name: 'Bookworm', description: 'Complete five books.', count: 5 },
  { code: 'ten-books', name: 'Dedicated Reader', description: 'Complete ten books.', count: 10 },
  { code: 'twenty-five-books', name: 'Library Explorer', description: 'Complete twenty-five books.', count: 25 },
  { code: 'fifty-books', name: 'Literary Legend', description: 'Complete fifty books.', count: 50 },
];

function getReadingStreak(dates) {
  const days = new Set(dates.map(row => new Date(row.read_date).toISOString().slice(0, 10)));
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  let cursor = days.has(today) ? today : yesterday;
  if (!days.has(cursor)) return 0;
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    const previous = new Date(`${cursor}T00:00:00.000Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    cursor = previous.toISOString().slice(0, 10);
  }
  return streak;
}

router.get('/me', authMiddleware, async (req, res) => {
  try {
    const [[goals], [counts], [total], [dates], [progress], [earned]] = await Promise.all([
      db.execute('SELECT period_code, target_books FROM reading_goals WHERE user_id = ?', [req.user.id]),
      db.execute(
        `SELECT
          SUM(completed_at >= UTC_DATE()) AS daily,
          SUM(completed_at >= DATE_SUB(UTC_DATE(), INTERVAL WEEKDAY(UTC_DATE()) DAY)) AS weekly,
          SUM(completed_at >= DATE_FORMAT(UTC_DATE(), '%Y-%m-01')) AS monthly
         FROM completed_books WHERE user_id = ?`,
        [req.user.id]
      ),
      db.execute('SELECT COUNT(*) AS count FROM completed_books WHERE user_id = ?', [req.user.id]),
      db.execute(
        `SELECT DISTINCT DATE_FORMAT(completed_at, '%Y-%m-%d') AS read_date
         FROM completed_books WHERE user_id = ?
         ORDER BY read_date DESC LIMIT 500`,
        [req.user.id]
      ),
      db.execute(
        `SELECT COUNT(*) AS in_progress,
          COALESCE(AVG(progress_percent), 0) AS average_progress
         FROM reading_progress WHERE user_id = ? AND progress_percent > 0 AND progress_percent < 100`,
        [req.user.id]
      ),
      db.execute(
        'SELECT achievement_code, unlocked_at FROM user_achievements WHERE user_id = ?',
        [req.user.id]
      ),
    ]);
    const totalBooks = Number(total[0].count);
    const streak = getReadingStreak(dates);
    const achievementCodes = new Set(earned.map(item => item.achievement_code));
    const newlyEarned = badgeDefinitions
      .filter(badge => totalBooks >= badge.count && !achievementCodes.has(badge.code))
      .map(badge => badge.code);
    if (streak >= 3 && !achievementCodes.has('three-day-streak'))
      newlyEarned.push('three-day-streak');
    if (newlyEarned.length) {
      for (const code of newlyEarned)
        await db.execute(
          'INSERT IGNORE INTO user_achievements (user_id, achievement_code) VALUES (?, ?)',
          [req.user.id, code]
        );
    }
    const [achievementRows] = await db.execute(
      'SELECT achievement_code, unlocked_at FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at',
      [req.user.id]
    );
    const goalMap = Object.fromEntries(goals.map(goal => [goal.period_code, Number(goal.target_books)]));
    const countMap = Object.fromEntries(periods.map(period => [period, Number(counts[0][period] || 0)]));
    const badges = new Map(badgeDefinitions.map(badge => [badge.code, badge]));
    badges.set('three-day-streak', {
      code: 'three-day-streak',
      name: 'Three-Day Streak',
      description: 'Complete a book on three consecutive days.',
    });
    res.json({
      goals: Object.fromEntries(periods.map(period => [period, goalMap[period] || (period === 'daily' ? 1 : period === 'weekly' ? 3 : 10)])),
      stats: {
        completed_total: totalBooks,
        daily_completed: countMap.daily,
        weekly_completed: countMap.weekly,
        monthly_completed: countMap.monthly,
        reading_streak_days: streak,
        currently_reading: Number(progress[0].in_progress),
        average_progress: Number(progress[0].average_progress),
      },
      achievements: achievementRows.map(item => ({
        ...(badges.get(item.achievement_code) || { code: item.achievement_code, name: 'Reading milestone', description: 'A KitabGhar reading achievement.' }),
        unlocked_at: item.unlocked_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load reading challenges' });
  }
});

router.put('/goals', authMiddleware, async (req, res) => {
  const goals = req.body?.goals;
  if (!goals || typeof goals !== 'object' || Array.isArray(goals)
    || periods.some(period => !Number.isInteger(Number(goals[period])) || Number(goals[period]) < 1 || Number(goals[period]) > 100))
    return res.status(400).json({ error: 'Set daily, weekly, and monthly goals from 1 to 100 books.' });
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    for (const period of periods)
      await connection.execute(
        `INSERT INTO reading_goals (user_id, period_code, target_books)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE target_books = VALUES(target_books)`,
        [req.user.id, period, Number(goals[period])]
      );
    await connection.commit();
    res.json({ message: 'Reading goals saved.', goals });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); }
      catch (rollbackError) { console.error('Could not roll back reading goals', rollbackError); }
    }
    console.error(err);
    res.status(500).json({ error: 'Could not save reading goals' });
  } finally {
    connection?.release();
  }
});

module.exports = router;
