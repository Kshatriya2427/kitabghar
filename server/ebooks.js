const router = require('express').Router();
const db = require('./db');
const { authMiddleware } = require('./auth');

function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return authMiddleware(req, res, next);
}

const bookSelect = `SELECT e.*, COALESCE(e.author_name, u.name, 'Unknown author') AS author_name,
  c.name AS category_name, s.name AS shelf_name, r.id AS rack_id,
  r.code AS rack_code, r.name AS rack_name,
  COALESCE(review_stats.rating, 0) AS rating,
  COALESCE(review_stats.review_count, 0) AS review_count,
  COALESCE(favorite_stats.favorite_count, 0) AS favorite_count,
  COALESCE(activity_stats.popularity, 0) AS popularity,
  COALESCE(activity_stats.trending_score, 0) AS trending_score,
  (e.is_free = 1 OR e.price = 0) AS is_free
  FROM ebooks e
  LEFT JOIN users u ON u.id = e.author_id
  LEFT JOIN categories c ON c.id = e.category_id
  LEFT JOIN shelves s ON s.id = e.shelf_id
  LEFT JOIN racks r ON r.id = s.rack_id
  LEFT JOIN (
    SELECT ebook_id, AVG(rating) AS rating, COUNT(*) AS review_count
    FROM reviews WHERE is_visible = 1 GROUP BY ebook_id
  ) AS review_stats ON review_stats.ebook_id = e.id
  LEFT JOIN (
    SELECT ebook_id, COUNT(*) AS favorite_count
    FROM book_favorites GROUP BY ebook_id
  ) AS favorite_stats ON favorite_stats.ebook_id = e.id
  LEFT JOIN (
    SELECT ebook_id,
      SUM(action IN ('view', 'read', 'download', 'borrow')) AS popularity,
      SUM(action IN ('view', 'read', 'download', 'borrow')
        AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)) AS trending_score
    FROM ebook_activity GROUP BY ebook_id
  ) AS activity_stats ON activity_stats.ebook_id = e.id`;

async function attachAccessLinks(books) {
  if (!books.length) return books;
  const ids = books.map(book => book.id);
  const placeholders = ids.map(() => '?').join(',');
  const [links] = await db.execute(
    `SELECT ebook_id, access_type, label, url, is_external
     FROM ebook_access_links WHERE ebook_id IN (${placeholders}) ORDER BY id`,
    ids
  );
  const linksByBook = new Map();
  for (const link of links) {
    const bookLinks = linksByBook.get(link.ebook_id) || [];
    bookLinks.push(link);
    linksByBook.set(link.ebook_id, bookLinks);
  }
  return books.map(book => ({ ...book, access_links: linksByBook.get(book.id) || [] }));
}

router.get('/categories', async (_req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name FROM categories ORDER BY name');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load categories' });
  }
});

router.get('/', async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filters = {
      rack: req.query.rack,
      shelf: req.query.shelf,
      category: req.query.category,
      level: req.query.level,
      class_level: req.query.class_level,
      course: req.query.course,
      semester: req.query.semester,
      language: req.query.language,
      price: req.query.price,
    };
    let sql = `${bookSelect}
      WHERE (e.is_written_book = 0
        OR (e.publication_status = 'approved' AND e.visibility = 'public'))`;
    const params = [];
    if (search) {
      sql += ` AND (e.title LIKE ? OR COALESCE(e.author_name, u.name) LIKE ?
        OR e.summary LIKE ? OR c.name LIKE ? OR e.course_name LIKE ?
        OR e.class_level LIKE ? OR e.education_level LIKE ?)`;
      params.push(...Array(7).fill(`%${search}%`));
    }
    if (filters.rack) { sql += ' AND r.id = ?'; params.push(filters.rack); }
    if (filters.shelf) { sql += ' AND s.id = ?'; params.push(filters.shelf); }
    if (filters.category) { sql += ' AND c.name = ?'; params.push(filters.category); }
    if (filters.level) { sql += ' AND e.education_level = ?'; params.push(filters.level); }
    if (filters.class_level) { sql += ' AND e.class_level = ?'; params.push(filters.class_level); }
    if (filters.course) { sql += ' AND e.course_name = ?'; params.push(filters.course); }
    if (filters.semester) { sql += ' AND e.semester = ?'; params.push(filters.semester); }
    if (filters.language) { sql += ' AND e.language = ?'; params.push(filters.language); }
    if (filters.price === 'free') sql += ' AND e.is_premium = 0 AND (e.is_free = 1 OR e.price = 0)';
    if (filters.price === 'paid') sql += ' AND (e.is_premium = 1 OR e.price > 0)';
    sql += ' ORDER BY e.created_at DESC, e.id DESC';
    const [rows] = await db.execute(sql, params);
    res.json(await attachAccessLinks(rows));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load ebooks' });
  }
});

router.get('/recommendations/preferences', authMiddleware, async (req, res) => {
  try {
    const [[preferences], [genres]] = await Promise.all([
      db.execute(
        'SELECT genre FROM user_genre_preferences WHERE user_id = ? ORDER BY genre',
        [req.user.id]
      ),
      db.query(
        `SELECT DISTINCT COALESCE(NULLIF(TRIM(e.genre), ''), c.name) AS genre
         FROM ebooks e LEFT JOIN categories c ON c.id = e.category_id
         WHERE (e.is_written_book = 0 OR (e.publication_status = 'approved' AND e.visibility = 'public'))
           AND COALESCE(NULLIF(TRIM(e.genre), ''), c.name) IS NOT NULL
         ORDER BY genre`
      ),
    ]);
    res.json({
      preferences: preferences.map(row => row.genre),
      available_genres: genres.map(row => row.genre),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load recommendation preferences' });
  }
});

router.put('/recommendations/preferences', authMiddleware, async (req, res) => {
  const genres = req.body?.genres;
  if (!Array.isArray(genres) || genres.length > 20
    || genres.some(genre => typeof genre !== 'string' || !genre.trim() || genre.trim().length > 100))
    return res.status(400).json({ error: 'Choose up to 20 valid genres.' });
  const normalized = [...new Map(genres.map(genre => [genre.trim().toLowerCase(), genre.trim()])).values()];
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    await connection.execute('DELETE FROM user_genre_preferences WHERE user_id = ?', [req.user.id]);
    for (const genre of normalized)
      await connection.execute(
        'INSERT INTO user_genre_preferences (user_id, genre) VALUES (?, ?)',
        [req.user.id, genre]
      );
    await connection.commit();
    res.json({ preferences: normalized, message: 'Your reading interests were saved.' });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); }
      catch (rollbackError) { console.error('Could not roll back recommendation preferences', rollbackError); }
    }
    console.error(err);
    res.status(500).json({ error: 'Could not save recommendation preferences' });
  } finally {
    connection?.release();
  }
});

router.get('/recommendations', authMiddleware, async (req, res) => {
  try {
    const [[interactions], [preferences], [books]] = await Promise.all([
      db.execute(
        `SELECT ebook_id, SUM(weight) AS weight
         FROM (
           SELECT ebook_id, 5 AS weight FROM book_favorites WHERE user_id = ?
           UNION ALL SELECT ebook_id, 4 FROM saved_books WHERE user_id = ?
           UNION ALL SELECT ebook_id, 3 FROM reading_progress WHERE user_id = ?
           UNION ALL SELECT ebook_id, IF(action = 'read', 2, 1)
             FROM ebook_activity WHERE user_id = ? AND action IN ('read', 'view', 'download', 'borrow')
         ) AS user_signals
         GROUP BY ebook_id`,
        [req.user.id, req.user.id, req.user.id, req.user.id]
      ),
      db.execute('SELECT genre FROM user_genre_preferences WHERE user_id = ?', [req.user.id]),
      db.execute(
        `${bookSelect}
         WHERE (e.is_written_book = 0
           OR (e.publication_status = 'approved' AND e.visibility = 'public'))`
      ),
    ]);
    const interactionWeights = new Map(interactions.map(row => [String(row.ebook_id), Number(row.weight)]));
    const categoryWeights = new Map();
    const genreWeights = new Map();
    const authorWeights = new Map();
    for (const book of books) {
      const weight = interactionWeights.get(String(book.id));
      if (!weight) continue;
      if (book.category_id) categoryWeights.set(String(book.category_id), (categoryWeights.get(String(book.category_id)) || 0) + weight);
      const genre = String(book.genre || book.category_name || '').toLowerCase();
      if (genre) genreWeights.set(genre, (genreWeights.get(genre) || 0) + weight);
      if (book.author_id) authorWeights.set(String(book.author_id), (authorWeights.get(String(book.author_id)) || 0) + weight);
    }
    const preferredGenres = preferences.map(row => row.genre.toLowerCase());
    const recommendations = books
      .filter(book => !interactionWeights.has(String(book.id)) && Number(book.author_id) !== Number(req.user.id))
      .map(book => {
        const genre = String(book.genre || book.category_name || '').toLowerCase();
        const category = String(book.category_name || '').toLowerCase();
        const genreMatch = preferredGenres.some(item => item === genre || item === category);
        const score = (genreWeights.get(genre) || 0) * 4
          + (categoryWeights.get(String(book.category_id)) || 0) * 2
          + (authorWeights.get(String(book.author_id)) || 0)
          + (genreMatch ? 8 : 0)
          + Number(book.popularity || 0) * 0.2
          + Number(book.favorite_count || 0)
          + Number(book.review_count || 0) * 0.25;
        return { book, score };
      })
      .sort((left, right) => right.score - left.score || Number(right.book.id) - Number(left.book.id))
      .slice(0, 12)
      .map(item => item.book);
    res.json({ books: await attachAccessLinks(recommendations), preferences: preferences.map(row => row.genre) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create personalized recommendations' });
  }
});

router.get('/:id/reviews', async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT r.id, r.rating, r.comment, u.name AS user_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       JOIN ebooks e ON e.id = r.ebook_id
       WHERE r.ebook_id = ? AND r.is_visible = 1 AND (e.is_written_book = 0
         OR (e.publication_status = 'approved' AND e.visibility = 'public'))
       ORDER BY r.id DESC`, [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load reviews' });
  }
});

router.get('/:id', optionalAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id) || Number(req.params.id) < 1)
    return res.status(400).json({ error: 'Book id is invalid' });
  try {
    const [rows] = await db.execute(
      `${bookSelect} WHERE e.id = ? AND (e.is_written_book = 0
        OR (e.publication_status = 'approved' AND e.visibility = 'public'))`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Book not found' });
    await db.execute(
      'INSERT INTO ebook_activity (user_id, ebook_id, action) VALUES (?, ?, ?)',
      [req.user?.id || null, req.params.id, 'view']
    );
    const [books] = await attachAccessLinks([rows[0]]);
    res.json(books[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load book details' });
  }
});

router.post('/', authMiddleware, async (req, res) => {
  if (!['author', 'admin'].includes(req.user.role))
    return res.status(403).json({ error: 'Only authors can add ebooks' });
  const { title, summary, price, file_path, category_id, shelf_id } = req.body || {};
  if (!title || !file_path) return res.status(400).json({ error: 'Title and file path are required' });
  if (Number(price) < 0) return res.status(400).json({ error: 'Price cannot be negative' });
  try {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        `INSERT INTO ebooks
          (title, summary, price, file_path, author_id, category_id, shelf_id, is_free)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [title.trim(), summary || '', Number(price) || 0, file_path, req.user.id,
          category_id || null, shelf_id || null, Number(price) === 0 ? 1 : 0]
      );
      await connection.execute(
        'INSERT INTO ebook_access_links (ebook_id, access_type, label, url) VALUES (?, ?, ?, ?)',
        [result.insertId, 'read', 'Open ebook', file_path]
      );
      await connection.commit();
      res.status(201).json({ id: result.insertId, message: 'Ebook published' });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not publish ebook' });
  }
});

router.post('/:id/reviews', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.id) || Number(req.params.id) < 1)
    return res.status(400).json({ error: 'Book id is invalid' });
  const rating = Number(req.body?.rating);
  const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    return res.status(400).json({ error: 'Rating must be between 1 and 5' });
  if (comment.length > 500)
    return res.status(400).json({ error: 'Review must be 500 characters or fewer' });
  try {
    const [books] = await db.execute(
      `SELECT id FROM ebooks WHERE id = ? AND (is_written_book = 0
        OR (publication_status = 'approved' AND visibility = 'public'))`,
      [req.params.id]
    );
    if (!books.length) return res.status(404).json({ error: 'Book not found' });
    await db.execute(
      'INSERT INTO reviews (user_id, ebook_id, rating, comment, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())',
      [req.user.id, req.params.id, rating, comment]
    );
    res.status(201).json({ message: 'Review added' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'You have already reviewed this book. Edit your existing review instead.' });
    console.error(err);
    res.status(500).json({ error: 'Could not add review' });
  }
});

module.exports = router;
