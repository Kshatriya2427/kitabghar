const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const sanitizeHtml = require('sanitize-html');
const db = require('./db');
const { authMiddleware, adminMiddleware } = require('./auth');
const { hasPremiumAccess } = require('./membership');

const uploadsRoot = path.join(__dirname, 'uploads');
const coversRoot = path.join(uploadsRoot, 'covers');
const writingRoot = path.join(uploadsRoot, 'writing');
fs.mkdirSync(coversRoot, { recursive: true });
fs.mkdirSync(writingRoot, { recursive: true });

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const imageStorage = multer.diskStorage({
  destination(_req, _file, callback) { callback(null, writingRoot); },
  filename(_req, file, callback) {
    callback(null, `${crypto.randomBytes(16).toString('hex')}${path.extname(file.originalname).toLowerCase()}`);
  },
});
const coverStorage = multer.diskStorage({
  destination(_req, _file, callback) { callback(null, coversRoot); },
  filename(_req, file, callback) {
    callback(null, `${crypto.randomBytes(16).toString('hex')}${path.extname(file.originalname).toLowerCase()}`);
  },
});
const writingImageUpload = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    if (!imageTypes.has(file.mimetype) || !['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(path.extname(file.originalname).toLowerCase()))
      return callback(new Error('Upload a JPG, PNG, WebP, or GIF image under 5 MB.'));
    callback(null, true);
  },
});
const coverUpload = multer({
  storage: coverStorage,
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
      || !['.jpg', '.jpeg', '.png', '.webp'].includes(path.extname(file.originalname).toLowerCase()))
      return callback(new Error('Upload a JPG, PNG, or WebP cover under 8 MB.'));
    callback(null, true);
  },
});

function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header) return next();
  return authMiddleware(req, res, next);
}

function cleanHtml(value) {
  return sanitizeHtml(String(value || ''), {
    allowedTags: [
      'p', 'br', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'ul', 'ol', 'li',
      'strong', 'b', 'em', 'i', 'u', 's', 'hr', 'div', 'span', 'a', 'img',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      '*': ['style'],
    },
    allowedStyles: {
      '*': { 'text-align': [/^(left|center|right|justify)$/] },
    },
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
    },
  });
}

function wordCount(html) {
  return cleanHtml(html).replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
}

async function ownBook(bookId, userId, executor = db) {
  const [rows] = await executor.execute(
    `SELECT id, author_id, title, subtitle, summary, category_id, genre, language, author_name,
      visibility, publication_status, is_premium, cover_path
     FROM ebooks WHERE id = ? AND is_written_book = 1`,
    [bookId]
  );
  const book = rows[0];
  return book && Number(book.author_id) === Number(userId) ? book : null;
}

async function premiumOrTrial(userId, executor = db) {
  return userId ? hasPremiumAccess(userId, executor) : false;
}

async function requireBookAccess(bookId, userId) {
  const [rows] = await db.execute(
    `SELECT id, author_id, title, subtitle, summary, category_id, genre,
      language, visibility, publication_status, is_premium
     FROM ebooks WHERE id = ? AND is_written_book = 1`,
    [bookId]
  );
  const book = rows[0];
  if (!book) return { error: 'Book not found', status: 404 };
  const isOwner = userId && Number(book.author_id) === Number(userId);
  if (!isOwner && (book.publication_status !== 'approved' || book.visibility !== 'public'))
    return { error: 'Book not found', status: 404 };
  if (book.is_premium && !isOwner && !(await premiumOrTrial(userId)))
    return { error: 'KitabGhar Premium is required to read this book', status: 403 };
  return { book, isOwner };
}

async function refreshPublicBook(bookId, executor = db) {
  await executor.execute(
    `UPDATE ebooks SET publication_status =
       CASE WHEN visibility = 'public' THEN 'pending' ELSE 'approved' END
     WHERE id = ? AND is_written_book = 1 AND publication_status = 'approved'`,
    [bookId]
  );
}

router.get('/mine', authMiddleware, async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT e.id, e.title, e.subtitle, e.summary, e.author_name, e.category_id, c.name AS category_name,
        e.genre, e.language, e.visibility, e.publication_status, e.cover_path,
        e.created_at, e.updated_at, COUNT(ch.id) AS chapter_count,
        COALESCE(SUM(ch.word_count), 0) AS word_count
       FROM ebooks e
       LEFT JOIN categories c ON c.id = e.category_id
       LEFT JOIN book_chapters ch ON ch.ebook_id = e.id
       WHERE e.author_id = ? AND e.is_written_book = 1
       GROUP BY e.id ORDER BY e.updated_at DESC, e.id DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load your written books' });
  }
});

router.post('/books', authMiddleware, async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subtitle = String(req.body?.subtitle || '').trim();
  const description = String(req.body?.description || '').trim();
  const authorName = String(req.body?.author_name || '').trim();
  const language = String(req.body?.language || 'English').trim();
  const genre = String(req.body?.genre || '').trim();
  const categoryId = req.body?.category_id ? Number(req.body.category_id) : null;
  if (!title || title.length > 200 || subtitle.length > 255 || description.length > 10000 || authorName.length > 150)
    return res.status(400).json({ error: 'Enter a title and keep the book details within the limits.' });
  if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId < 1))
    return res.status(400).json({ error: 'Choose a valid category.' });
  if (language.length > 60 || genre.length > 100)
    return res.status(400).json({ error: 'Language or genre is too long.' });
  try {
    const premium = await premiumOrTrial(req.user.id);
    if (!premium) {
      const [[limit], [count]] = await Promise.all([
        db.execute(`SELECT setting_value FROM platform_settings WHERE setting_key = 'free_writing_book_limit'`),
        db.execute('SELECT COUNT(*) AS count FROM ebooks WHERE author_id = ? AND is_written_book = 1', [req.user.id]),
      ]);
      if (Number(count[0].count) >= Number(limit[0]?.setting_value || 5))
        return res.status(403).json({ error: 'Your free writing limit is reached. Upgrade to Premium for more books.' });
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [users] = await connection.execute('SELECT name FROM users WHERE id = ?', [req.user.id]);
      if (!users[0]) throw new Error('User account was not found.');
      const [result] = await connection.execute(
        `INSERT INTO ebooks
          (title, subtitle, summary, price, file_path, author_id, author_name, category_id,
           language, is_free, is_written_book, publication_status, visibility, genre)
         VALUES (?, ?, ?, 0, 'kitabghar://written-book', ?, ?, ?, ?, 1, 1, 'draft', 'private', ?)`,
        [title, subtitle || null, description, req.user.id, authorName || users[0].name, categoryId, language, genre || null]
      );
      await connection.execute(
        `INSERT INTO book_chapters (ebook_id, chapter_number, title, content_html)
         VALUES (?, 1, 'Chapter 1', '')`,
        [result.insertId]
      );
      await connection.commit();
      res.status(201).json({ id: result.insertId, message: 'Draft created.' });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  } catch (err) {
    if (err.message === 'User account was not found.')
      return res.status(404).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Could not create your draft' });
  }
});

router.get('/books/:bookId/preview', authMiddleware, async (req, res) => {
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const [chapters] = await db.execute(
      `SELECT id, chapter_number, title, content_html, word_count, updated_at
       FROM book_chapters WHERE ebook_id = ? ORDER BY chapter_number`,
      [book.id]
    );
    res.json({ book, chapters });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not preview your book' });
  }
});

router.patch('/books/:bookId', authMiddleware, async (req, res) => {
  const { title, subtitle, description, author_name: authorNameInput, category_id: categoryIdInput, genre, language } = req.body || {};
  const titleValue = String(title || '').trim();
  const authorName = String(authorNameInput || '').trim();
  const subtitleValue = String(subtitle || '').trim();
  const descriptionValue = String(description || '').trim();
  const genreValue = String(genre || '').trim();
  const languageValue = String(language || 'English').trim();
  const categoryId = categoryIdInput ? Number(categoryIdInput) : null;
  if (!titleValue || titleValue.length > 200 || subtitleValue.length > 255
    || descriptionValue.length > 10000 || authorName.length > 150
    || genreValue.length > 100 || languageValue.length > 60)
    return res.status(400).json({ error: 'Book details are invalid or too long.' });
  if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId < 1))
    return res.status(400).json({ error: 'Choose a valid category.' });
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    await db.execute(
      `UPDATE ebooks SET title = ?, subtitle = ?, summary = ?, author_name = ?, category_id = ?,
        genre = ?, language = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND author_id = ?`,
      [titleValue, subtitleValue || null, descriptionValue, authorName || book.author_name,
        categoryId, genreValue || null, languageValue, book.id, req.user.id]
    );
    await refreshPublicBook(book.id);
    res.json({ message: 'Book details saved.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save book details' });
  }
});

router.post('/books/:bookId/chapters', authMiddleware, async (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title || title.length > 200) return res.status(400).json({ error: 'Chapter title is required.' });
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const premium = await premiumOrTrial(req.user.id);
    const [[settings], [chapterCounts]] = await Promise.all([
      db.execute(`SELECT setting_value FROM platform_settings WHERE setting_key = 'free_writing_chapter_limit'`),
      db.execute('SELECT COUNT(*) AS count FROM book_chapters WHERE ebook_id = ?', [book.id]),
    ]);
    const chapterLimit = premium ? 500 : Number(settings[0]?.setting_value || 20);
    if (Number(chapterCounts[0].count) >= chapterLimit)
      return res.status(403).json({ error: `This plan allows up to ${chapterLimit} chapters per book.` });
    const chapterNumber = Number(chapterCounts[0].count) + 1;
    const [result] = await db.execute(
      `INSERT INTO book_chapters (ebook_id, chapter_number, title, content_html)
       VALUES (?, ?, ?, '')`,
      [book.id, chapterNumber, title]
    );
    await refreshPublicBook(book.id);
    res.status(201).json({ id: result.insertId, chapter_number: chapterNumber, title });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not add chapter' });
  }
});

router.put('/books/:bookId/chapters/:chapterId', authMiddleware, async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const contentHtml = cleanHtml(req.body?.content_html || '');
  if (!title || title.length > 200 || contentHtml.length > 500000)
    return res.status(400).json({ error: 'Chapter content is too long or the title is missing.' });
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const [result] = await db.execute(
      `UPDATE book_chapters SET title = ?, content_html = ?, word_count = ?
       WHERE id = ? AND ebook_id = ?`,
      [title, contentHtml, wordCount(contentHtml), req.params.chapterId, book.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Chapter not found' });
    await refreshPublicBook(book.id);
    res.json({ message: 'Chapter saved.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save chapter' });
  }
});

router.delete('/books/:bookId/chapters/:chapterId', authMiddleware, async (req, res) => {
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const [[count]] = await db.execute('SELECT COUNT(*) AS count FROM book_chapters WHERE ebook_id = ?', [book.id]);
    if (Number(count.count) <= 1)
      return res.status(400).json({ error: 'A book must keep at least one chapter.' });
    const [result] = await db.execute(
      'DELETE FROM book_chapters WHERE id = ? AND ebook_id = ?',
      [req.params.chapterId, book.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Chapter not found' });
    await refreshPublicBook(book.id);
    res.json({ message: 'Chapter deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete chapter' });
  }
});

router.post('/books/:bookId/publish', authMiddleware, async (req, res) => {
  const visibility = req.body?.visibility || 'public';
  if (!['public', 'private'].includes(visibility))
    return res.status(400).json({ error: 'Choose public or private visibility.' });
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const [[chapters]] = await db.execute(
      `SELECT COUNT(*) AS total,
        SUM(word_count) AS words FROM book_chapters WHERE ebook_id = ?`,
      [book.id]
    );
    if (!Number(chapters.total) || !Number(chapters.words))
      return res.status(400).json({ error: 'Add some chapter content before publishing.' });
    const status = visibility === 'public' ? 'pending' : 'approved';
    await db.execute(
      `UPDATE ebooks SET visibility = ?, publication_status = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND author_id = ?`,
      [visibility, status, book.id, req.user.id]
    );
    res.json({
      message: visibility === 'public'
        ? 'Submitted for moderator review. Your book will appear publicly after approval.'
        : 'Your book is published privately and visible only to you.',
      publication_status: status,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not publish your book' });
  }
});

router.delete('/books/:bookId', authMiddleware, async (req, res) => {
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) return res.status(404).json({ error: 'Book not found' });
    await db.execute('DELETE FROM ebooks WHERE id = ? AND author_id = ?', [book.id, req.user.id]);
    if (book.cover_path) {
      const cover = path.resolve(__dirname, book.cover_path);
      if (cover.startsWith(`${coversRoot}${path.sep}`)) await fs.promises.unlink(cover).catch(err => {
        if (err.code !== 'ENOENT') throw err;
      });
    }
    res.json({ message: 'Your book was deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete your book' });
  }
});

router.post('/books/:bookId/cover', authMiddleware, (req, res, next) => {
  coverUpload.single('cover')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a cover image.' });
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) {
      await fs.promises.unlink(req.file.path);
      return res.status(404).json({ error: 'Book not found' });
    }
    const coverPath = path.relative(__dirname, req.file.path).split(path.sep).join('/');
    await db.execute(
      `UPDATE ebooks SET cover_path = ?, cover_source = 'manual',
        cover_extraction_status = 'skipped' WHERE id = ? AND author_id = ?`,
      [coverPath, book.id, req.user.id]
    );
    if (book.cover_path) {
      const oldCover = path.resolve(__dirname, book.cover_path);
      if (oldCover.startsWith(`${coversRoot}${path.sep}`) && oldCover !== req.file.path)
        await fs.promises.unlink(oldCover).catch(err => { if (err.code !== 'ENOENT') throw err; });
    }
    res.json({ cover_path: coverPath, message: 'Book cover uploaded.' });
  } catch (err) {
    if (req.file?.path) await fs.promises.unlink(req.file.path).catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Could not upload book cover' });
  }
});

router.post('/books/:bookId/images', authMiddleware, (req, res, next) => {
  writingImageUpload.single('image')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an image.' });
  try {
    const book = await ownBook(req.params.bookId, req.user.id);
    if (!book) {
      await fs.promises.unlink(req.file.path);
      return res.status(404).json({ error: 'Book not found' });
    }
    res.status(201).json({ url: `/uploads/writing/${path.basename(req.file.path)}` });
  } catch (err) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Could not upload chapter image' });
  }
});

router.get('/books/:bookId/read', optionalAuth, async (req, res) => {
  try {
    const access = await requireBookAccess(req.params.bookId, req.user?.id);
    if (access.error) return res.status(access.status).json({ error: access.error });
    const [chapters] = await db.execute(
      `SELECT id, chapter_number, title, content_html, word_count
       FROM book_chapters WHERE ebook_id = ? ORDER BY chapter_number`,
      [access.book.id]
    );
    if (req.user?.id) {
      await db.execute(
        'INSERT INTO ebook_activity (user_id, ebook_id, action) VALUES (?, ?, ?)',
        [req.user.id, access.book.id, 'read']
      );
    }
    res.json({ book: access.book, chapters });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not open this book' });
  }
});

router.get('/admin/review', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT e.id, e.title, e.subtitle, e.author_name, e.summary, e.genre, e.language,
        e.cover_path, e.created_at, c.name AS category_name,
        COUNT(ch.id) AS chapter_count, COALESCE(SUM(ch.word_count), 0) AS word_count
       FROM ebooks e
       LEFT JOIN categories c ON c.id = e.category_id
       LEFT JOIN book_chapters ch ON ch.ebook_id = e.id
       WHERE e.is_written_book = 1 AND e.publication_status = 'pending'
       GROUP BY e.id ORDER BY e.created_at ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load books awaiting review' });
  }
});

router.get('/admin/authors', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.email, COUNT(e.id) AS written_books,
        SUM(e.publication_status = 'approved' AND e.visibility = 'public') AS published_books
       FROM users u LEFT JOIN ebooks e ON e.author_id = u.id AND e.is_written_book = 1
       WHERE u.role = 'author' OR e.id IS NOT NULL
       GROUP BY u.id ORDER BY written_books DESC, u.name`
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load author accounts' });
  }
});

router.get('/admin/books/:bookId/preview', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [books] = await db.execute(
      `SELECT e.id, e.title, e.subtitle, e.summary, e.author_name, e.genre, e.language,
        c.name AS category_name, e.cover_path, e.publication_status, e.visibility
       FROM ebooks e LEFT JOIN categories c ON c.id = e.category_id
       WHERE e.id = ? AND e.is_written_book = 1`,
      [req.params.bookId]
    );
    if (!books[0]) return res.status(404).json({ error: 'Written book not found' });
    const [chapters] = await db.execute(
      `SELECT id, chapter_number, title, content_html, word_count
       FROM book_chapters WHERE ebook_id = ? ORDER BY chapter_number`,
      [req.params.bookId]
    );
    res.json({ book: books[0], chapters });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not preview submitted book' });
  }
});

router.put('/admin/books/:bookId/review', authMiddleware, adminMiddleware, async (req, res) => {
  const status = req.body?.status;
  if (!['approved', 'rejected'].includes(status))
    return res.status(400).json({ error: 'Choose approve or reject.' });
  try {
    const [result] = await db.execute(
      `UPDATE ebooks SET publication_status = ?, visibility = 'public',
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND is_written_book = 1 AND publication_status = 'pending'`,
      [status, req.params.bookId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Pending book not found' });
    res.json({ message: status === 'approved' ? 'Book approved and published.' : 'Book rejected.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update book review' });
  }
});

router.get('/admin/reports', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT r.id, r.ebook_id, e.title, r.user_id, u.name AS user_name,
        u.email, r.reason, r.details, r.status, r.admin_note, r.created_at
       FROM book_reports r
       JOIN ebooks e ON e.id = r.ebook_id
       JOIN users u ON u.id = r.user_id
       ORDER BY FIELD(r.status, 'pending', 'reviewed', 'dismissed'), r.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load book reports' });
  }
});

router.post('/books/:bookId/reports', authMiddleware, async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  const details = String(req.body?.details || '').trim();
  if (!reason || reason.length > 80 || details.length > 1000)
    return res.status(400).json({ error: 'Choose a reason and keep details under 1000 characters.' });
  try {
    const [result] = await db.execute(
      `INSERT INTO book_reports (ebook_id, user_id, reason, details)
       VALUES (?, ?, ?, ?)`,
      [req.params.bookId, req.user.id, reason, details]
    );
    res.status(201).json({ id: result.insertId, message: 'Report sent to the library team.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not submit report' });
  }
});

router.put('/admin/reports/:reportId', authMiddleware, adminMiddleware, async (req, res) => {
  const status = req.body?.status;
  const note = String(req.body?.admin_note || '').trim();
  if (!['reviewed', 'dismissed'].includes(status) || note.length > 1000)
    return res.status(400).json({ error: 'Report update is invalid.' });
  try {
    const [result] = await db.execute(
      `UPDATE book_reports SET status = ?, admin_note = ?, reviewed_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [status, note || null, req.params.reportId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Report not found' });
    res.json({ message: 'Report updated.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update report' });
  }
});

module.exports = router;
