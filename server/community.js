const router = require('express').Router();
const db = require('./db');
const { authMiddleware, adminMiddleware } = require('./auth');

function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return authMiddleware(req, res, next);
}

function validId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0;
}

async function visibleBook(bookId, userId) {
  const [rows] = await db.execute(
    `SELECT id FROM ebooks
     WHERE id = ? AND (is_written_book = 0
       OR (publication_status = 'approved' AND visibility = 'public')
       OR author_id = ?)`,
    [bookId, userId || 0]
  );
  return rows[0] || null;
}

async function visibleTarget(type, targetId) {
  if (type === 'review') {
    const [rows] = await db.execute(
      `SELECT r.id, r.ebook_id FROM reviews r
       JOIN ebooks e ON e.id = r.ebook_id
       WHERE r.id = ? AND r.is_visible = 1 AND (e.is_written_book = 0
         OR (e.publication_status = 'approved' AND e.visibility = 'public'))`,
      [targetId]
    );
    return rows[0] || null;
  }
  if (type === 'discussion') {
    const [rows] = await db.execute(
      `SELECT d.id, d.ebook_id FROM book_discussions d
       JOIN ebooks e ON e.id = d.ebook_id
       WHERE d.id = ? AND d.is_visible = 1 AND (e.is_written_book = 0
         OR (e.publication_status = 'approved' AND e.visibility = 'public'))`,
      [targetId]
    );
    return rows[0] || null;
  }
  return null;
}

router.put('/reviews/:targetId', authMiddleware, async (req, res) => {
  const rating = Number(req.body?.rating);
  const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
  if (!validId(req.params.targetId)) return res.status(400).json({ error: 'Review id is invalid' });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > 500)
    return res.status(400).json({ error: 'Enter a 1–5 star rating and a review under 500 characters.' });
  try {
    const [rows] = await db.execute(
      'SELECT id FROM reviews WHERE id = ? AND user_id = ? AND is_visible = 1',
      [req.params.targetId, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Review not found' });
    await db.execute(
      'UPDATE reviews SET rating = ?, comment = ? WHERE id = ? AND user_id = ?',
      [rating, comment, req.params.targetId, req.user.id]
    );
    res.json({ message: 'Review updated.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update this review' });
  }
});

router.get('/books/:bookId', optionalAuth, async (req, res) => {
  if (!validId(req.params.bookId)) return res.status(400).json({ error: 'Book id is invalid' });
  try {
    const book = await visibleBook(req.params.bookId, req.user?.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const readerId = req.user?.id || 0;
    const [[reviews], [discussions], [comments]] = await Promise.all([
      db.execute(
        `SELECT r.id, r.user_id, r.rating, r.comment, r.created_at, u.name AS user_name,
          (SELECT COUNT(*) FROM community_likes l
           WHERE l.target_type = 'review' AND l.target_id = r.id) AS like_count,
          (SELECT COUNT(*) FROM community_comments cc
           WHERE cc.target_type = 'review' AND cc.target_id = r.id AND cc.is_visible = 1) AS comment_count,
          EXISTS(SELECT 1 FROM community_likes l
            WHERE l.user_id = ? AND l.target_type = 'review' AND l.target_id = r.id) AS is_liked
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.ebook_id = ? AND r.is_visible = 1
         ORDER BY r.created_at DESC, r.id DESC LIMIT 50`,
        [readerId, req.params.bookId]
      ),
      db.execute(
        `SELECT d.id, d.user_id, d.title, d.body, d.created_at, u.name AS user_name,
          (SELECT COUNT(*) FROM community_likes l
           WHERE l.target_type = 'discussion' AND l.target_id = d.id) AS like_count,
          (SELECT COUNT(*) FROM community_comments cc
           WHERE cc.target_type = 'discussion' AND cc.target_id = d.id AND cc.is_visible = 1) AS comment_count,
          EXISTS(SELECT 1 FROM community_likes l
            WHERE l.user_id = ? AND l.target_type = 'discussion' AND l.target_id = d.id) AS is_liked
         FROM book_discussions d JOIN users u ON u.id = d.user_id
         WHERE d.ebook_id = ? AND d.is_visible = 1
         ORDER BY d.created_at DESC, d.id DESC LIMIT 50`,
        [readerId, req.params.bookId]
      ),
      db.execute(
        `SELECT cc.id, cc.target_type, cc.target_id, cc.body, cc.created_at, u.name AS user_name
         FROM community_comments cc
         JOIN users u ON u.id = cc.user_id
         LEFT JOIN reviews r ON cc.target_type = 'review' AND r.id = cc.target_id
         LEFT JOIN book_discussions d ON cc.target_type = 'discussion' AND d.id = cc.target_id
         WHERE cc.is_visible = 1 AND (
           (cc.target_type = 'review' AND r.ebook_id = ? AND r.is_visible = 1)
           OR (cc.target_type = 'discussion' AND d.ebook_id = ? AND d.is_visible = 1)
         )
         ORDER BY cc.created_at, cc.id`,
        [req.params.bookId, req.params.bookId]
      ),
    ]);
    const commentsByTarget = new Map();
    for (const comment of comments) {
      const key = `${comment.target_type}:${comment.target_id}`;
      const list = commentsByTarget.get(key) || [];
      list.push(comment);
      commentsByTarget.set(key, list);
    }
    const withComments = (item, type) => {
      const { user_id: ownerId, ...publicItem } = item;
      return {
        ...publicItem,
        is_owner: Number(ownerId) === Number(req.user?.id || 0),
        comments: commentsByTarget.get(`${type}:${item.id}`) || [],
      };
    };
    res.json({
      reviews: reviews.map(item => withComments(item, 'review')),
      discussions: discussions.map(item => withComments(item, 'discussion')),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load the reader community' });
  }
});

router.post('/books/:bookId/discussions', authMiddleware, async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!validId(req.params.bookId)) return res.status(400).json({ error: 'Book id is invalid' });
  if (!title || title.length > 160 || !body || body.length > 3000)
    return res.status(400).json({ error: 'Add a title and discussion under 3,000 characters.' });
  try {
    const book = await visibleBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const [result] = await db.execute(
      'INSERT INTO book_discussions (ebook_id, user_id, title, body) VALUES (?, ?, ?, ?)',
      [req.params.bookId, req.user.id, title, body]
    );
    res.status(201).json({ id: result.insertId, message: 'Discussion posted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not post this discussion' });
  }
});

async function postComment(req, res, type) {
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  const targetId = req.params.targetId;
  if (!validId(targetId)) return res.status(400).json({ error: 'Post id is invalid' });
  if (!body || body.length > 1500)
    return res.status(400).json({ error: 'Comment must be between 1 and 1,500 characters.' });
  try {
    const target = await visibleTarget(type, targetId);
    if (!target || !(await visibleBook(target.ebook_id, req.user.id)))
      return res.status(404).json({ error: 'Post not found' });
    const [result] = await db.execute(
      'INSERT INTO community_comments (target_type, target_id, user_id, body) VALUES (?, ?, ?, ?)',
      [type, targetId, req.user.id, body]
    );
    res.status(201).json({ id: result.insertId, message: 'Comment posted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not post this comment' });
  }
}

router.post('/reviews/:targetId/comments', authMiddleware, (req, res) => postComment(req, res, 'review'));
router.post('/discussions/:targetId/comments', authMiddleware, (req, res) => postComment(req, res, 'discussion'));

async function toggleLike(req, res, type) {
  const targetId = req.params.targetId;
  if (!validId(targetId)) return res.status(400).json({ error: 'Post id is invalid' });
  try {
    const target = await visibleTarget(type, targetId);
    if (!target || !(await visibleBook(target.ebook_id, req.user.id)))
      return res.status(404).json({ error: 'Post not found' });
    const [deleted] = await db.execute(
      'DELETE FROM community_likes WHERE user_id = ? AND target_type = ? AND target_id = ?',
      [req.user.id, type, targetId]
    );
    if (deleted.affectedRows) return res.json({ liked: false });
    await db.execute(
      'INSERT IGNORE INTO community_likes (user_id, target_type, target_id) VALUES (?, ?, ?)',
      [req.user.id, type, targetId]
    );
    res.json({ liked: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update your reaction' });
  }
}

router.post('/reviews/:targetId/like', authMiddleware, (req, res) => toggleLike(req, res, 'review'));
router.post('/discussions/:targetId/like', authMiddleware, (req, res) => toggleLike(req, res, 'discussion'));

router.post('/reports', authMiddleware, async (req, res) => {
  const { target_type: type, target_id: targetId } = req.body || {};
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  const details = typeof req.body?.details === 'string' ? req.body.details.trim() : '';
  if (!['review', 'discussion', 'comment'].includes(type) || !validId(targetId))
    return res.status(400).json({ error: 'Choose a valid community post to report.' });
  if (!reason || reason.length > 80 || details.length > 1000)
    return res.status(400).json({ error: 'Provide a reason and keep details under 1,000 characters.' });
  try {
    let target;
    if (type === 'comment') {
      const [rows] = await db.execute(
        `SELECT cc.id, COALESCE(r.ebook_id, d.ebook_id) AS ebook_id
         FROM community_comments cc
         LEFT JOIN reviews r ON cc.target_type = 'review' AND r.id = cc.target_id
         LEFT JOIN book_discussions d ON cc.target_type = 'discussion' AND d.id = cc.target_id
         WHERE cc.id = ? AND cc.is_visible = 1
           AND ((cc.target_type = 'review' AND r.is_visible = 1)
             OR (cc.target_type = 'discussion' AND d.is_visible = 1))`,
        [targetId]
      );
      target = rows[0];
    } else {
      target = await visibleTarget(type, targetId);
    }
    if (!target || !target.ebook_id || !(await visibleBook(target.ebook_id, req.user.id)))
      return res.status(404).json({ error: 'Post not found' });
    await db.execute(
      `INSERT INTO community_reports
        (target_type, target_id, ebook_id, reporter_id, reason, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [type, targetId, target.ebook_id, req.user.id, reason, details]
    );
    res.status(201).json({ message: 'Report sent to the moderation team.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not submit this report' });
  }
});

router.get('/admin/reports', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT cr.*, e.title AS book_title, reporter.name AS reporter_name,
        COALESCE(r.comment, d.body, cc.body) AS content_body,
        COALESCE(review_author.name, discussion_author.name, comment_author.name) AS content_author
       FROM community_reports cr
       JOIN ebooks e ON e.id = cr.ebook_id
       JOIN users reporter ON reporter.id = cr.reporter_id
       LEFT JOIN reviews r ON cr.target_type = 'review' AND r.id = cr.target_id
       LEFT JOIN users review_author ON review_author.id = r.user_id
       LEFT JOIN book_discussions d ON cr.target_type = 'discussion' AND d.id = cr.target_id
       LEFT JOIN users discussion_author ON discussion_author.id = d.user_id
       LEFT JOIN community_comments cc ON cr.target_type = 'comment' AND cc.id = cr.target_id
       LEFT JOIN users comment_author ON comment_author.id = cc.user_id
       ORDER BY FIELD(cr.status, 'pending', 'resolved', 'dismissed'), cr.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load community reports' });
  }
});

router.put('/admin/reports/:reportId', authMiddleware, adminMiddleware, async (req, res) => {
  const status = req.body?.status;
  const hideContent = req.body?.hide_content === true;
  const adminNote = typeof req.body?.admin_note === 'string' ? req.body.admin_note.trim() : '';
  if (!validId(req.params.reportId) || !['resolved', 'dismissed'].includes(status)
    || adminNote.length > 1000 || (hideContent && status !== 'resolved'))
    return res.status(400).json({ error: 'Choose a valid moderation action.' });
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [reports] = await connection.execute(
      'SELECT target_type, target_id FROM community_reports WHERE id = ? FOR UPDATE',
      [req.params.reportId]
    );
    const report = reports[0];
    if (!report) {
      await connection.rollback();
      return res.status(404).json({ error: 'Report not found' });
    }
    if (hideContent) {
      const table = report.target_type === 'review' ? 'reviews'
        : report.target_type === 'discussion' ? 'book_discussions' : 'community_comments';
      await connection.execute(`UPDATE ${table} SET is_visible = 0 WHERE id = ?`, [report.target_id]);
    }
    await connection.execute(
      `UPDATE community_reports SET status = ?, admin_note = ?, reviewed_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [status, adminNote || null, req.params.reportId]
    );
    await connection.commit();
    res.json({ message: hideContent ? 'Content hidden and report resolved.' : 'Report updated.' });
  } catch (err) {
    if (connection) await connection.rollback();
    console.error(err);
    res.status(500).json({ error: 'Could not update this community report' });
  } finally {
    connection?.release();
  }
});

module.exports = router;
