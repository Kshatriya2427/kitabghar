const router = require('express').Router();
const db = require('./db');
const { authMiddleware } = require('./auth');

function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return authMiddleware(req, res, next);
}

const publicBookCondition = `e.is_written_book = 0
  OR (e.publication_status = 'approved' AND e.visibility = 'public')`;

async function profileFor(authorId) {
  const [rows] = await db.execute(
    `SELECT u.id AS author_id, COALESCE(ap.display_name, u.name) AS display_name,
      ap.biography, ap.website_url,
      (SELECT COUNT(*) FROM ebooks e WHERE e.author_id = u.id AND (${publicBookCondition})) AS published_books,
      (SELECT COUNT(*) FROM author_follows f WHERE f.author_id = u.id) AS follower_count,
      (SELECT ROUND(AVG(r.rating), 1)
       FROM ebooks e JOIN reviews r ON r.ebook_id = e.id AND r.is_visible = 1
       WHERE e.author_id = u.id AND (${publicBookCondition})) AS average_rating
     FROM users u LEFT JOIN author_profiles ap ON ap.author_id = u.id
     WHERE u.id = ? AND (u.role = 'author' OR EXISTS (
       SELECT 1 FROM ebooks e WHERE e.author_id = u.id AND (${publicBookCondition})
     ))`,
    [authorId]
  );
  return rows[0] || null;
}

async function authorRole(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT u.role, EXISTS(
        SELECT 1 FROM ebooks e WHERE e.author_id = u.id AND (${publicBookCondition})
      ) AS has_public_books
       FROM users u WHERE u.id = ?`,
      [req.user.id]
    );
    if (rows[0]?.role !== 'author' && !rows[0]?.has_public_books)
      return res.status(403).json({ error: 'An author account is required to manage this profile.' });
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not verify author access' });
  }
}

router.get('/', async (_req, res) => {
  try {
    const [authors] = await db.query(
      `SELECT u.id AS author_id, COALESCE(ap.display_name, u.name) AS display_name,
        ap.biography, ap.website_url,
        (SELECT COUNT(*) FROM ebooks e WHERE e.author_id = u.id AND (${publicBookCondition})) AS published_books,
        (SELECT COUNT(*) FROM author_follows f WHERE f.author_id = u.id) AS follower_count,
        (SELECT ROUND(AVG(r.rating), 1)
         FROM ebooks e JOIN reviews r ON r.ebook_id = e.id AND r.is_visible = 1
         WHERE e.author_id = u.id AND (${publicBookCondition})) AS average_rating
       FROM users u LEFT JOIN author_profiles ap ON ap.author_id = u.id
       WHERE u.role = 'author' OR EXISTS (
         SELECT 1 FROM ebooks e WHERE e.author_id = u.id AND (${publicBookCondition})
       )
       ORDER BY published_books DESC, display_name LIMIT 100`
    );
    res.json(authors);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load author profiles' });
  }
});

router.get('/me/profile', authMiddleware, authorRole, async (req, res) => {
  try {
    const profile = await profileFor(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Author profile not found' });
    res.json(profile);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load your author profile' });
  }
});

router.put('/me/profile', authMiddleware, authorRole, async (req, res) => {
  const displayName = typeof req.body?.display_name === 'string' ? req.body.display_name.trim() : '';
  const biography = typeof req.body?.biography === 'string' ? req.body.biography.trim() : '';
  const website = typeof req.body?.website_url === 'string' ? req.body.website_url.trim() : '';
  if (displayName.length > 120 || biography.length > 5000 || website.length > 255)
    return res.status(400).json({ error: 'Keep your display name under 120 and biography under 5,000 characters.' });
  if (website) {
    try {
      const parsed = new URL(website);
      if (!['http:', 'https:'].includes(parsed.protocol))
        return res.status(400).json({ error: 'Website must use HTTP or HTTPS.' });
    } catch {
      return res.status(400).json({ error: 'Enter a valid website URL.' });
    }
  }
  try {
    await db.execute(
      `INSERT INTO author_profiles (author_id, display_name, biography, website_url)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name = VALUES(display_name),
         biography = VALUES(biography), website_url = VALUES(website_url)`,
      [req.user.id, displayName || null, biography, website || null]
    );
    res.json(await profileFor(req.user.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save your author profile' });
  }
});

router.get('/me/following', authMiddleware, async (req, res) => {
  try {
    const [authors] = await db.execute(
      `SELECT u.id AS author_id, COALESCE(ap.display_name, u.name) AS display_name,
        ap.biography, ap.website_url,
        (SELECT COUNT(*) FROM ebooks e WHERE e.author_id = u.id AND (${publicBookCondition})) AS published_books,
        (SELECT ROUND(AVG(r.rating), 1)
         FROM ebooks e JOIN reviews r ON r.ebook_id = e.id AND r.is_visible = 1
         WHERE e.author_id = u.id AND (${publicBookCondition})) AS average_rating
       FROM author_follows f
       JOIN users u ON u.id = f.author_id
       LEFT JOIN author_profiles ap ON ap.author_id = u.id
       WHERE f.reader_id = ? ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json(authors);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load followed authors' });
  }
});

router.post('/:authorId/follow', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.authorId) || Number(req.params.authorId) < 1)
    return res.status(400).json({ error: 'Author id is invalid' });
  if (Number(req.params.authorId) === Number(req.user.id))
    return res.status(400).json({ error: 'You cannot follow your own profile.' });
  try {
    const profile = await profileFor(req.params.authorId);
    if (!profile) return res.status(404).json({ error: 'Author not found' });
    await db.execute(
      'INSERT IGNORE INTO author_follows (reader_id, author_id) VALUES (?, ?)',
      [req.user.id, req.params.authorId]
    );
    res.json({ following: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not follow this author' });
  }
});

router.delete('/:authorId/follow', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.authorId) || Number(req.params.authorId) < 1)
    return res.status(400).json({ error: 'Author id is invalid' });
  try {
    await db.execute(
      'DELETE FROM author_follows WHERE reader_id = ? AND author_id = ?',
      [req.user.id, req.params.authorId]
    );
    res.json({ following: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not unfollow this author' });
  }
});

router.get('/:authorId', optionalAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.authorId) || Number(req.params.authorId) < 1)
    return res.status(400).json({ error: 'Author id is invalid' });
  try {
    const profile = await profileFor(req.params.authorId);
    if (!profile) return res.status(404).json({ error: 'Author not found' });
    const [[books], [followed]] = await Promise.all([
      db.execute(
        `SELECT e.id, e.title, e.subtitle, e.summary, e.author_name, e.author_id,
          e.genre, e.language, e.cover_path, e.is_premium, e.price,
          c.name AS category_name, COALESCE(review_stats.rating, 0) AS rating,
          COALESCE(review_stats.review_count, 0) AS review_count
         FROM ebooks e
         LEFT JOIN categories c ON c.id = e.category_id
         LEFT JOIN (
           SELECT ebook_id, AVG(rating) AS rating, COUNT(*) AS review_count
           FROM reviews WHERE is_visible = 1 GROUP BY ebook_id
         ) AS review_stats ON review_stats.ebook_id = e.id
         WHERE e.author_id = ? AND (${publicBookCondition})
         ORDER BY e.created_at DESC, e.id DESC`,
        [req.params.authorId]
      ),
      req.user?.id
        ? db.execute(
          'SELECT 1 FROM author_follows WHERE reader_id = ? AND author_id = ?',
          [req.user.id, req.params.authorId]
        )
        : Promise.resolve([[], []]),
    ]);
    res.json({ ...profile, books, is_following: Boolean(followed.length) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load this author profile' });
  }
});

module.exports = router;
