const router = require('express').Router();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('./db');
const { authMiddleware, adminMiddleware } = require('./auth');
const { hasPremiumAccess } = require('./membership');

const uploadsRoot = path.join(__dirname, 'uploads');
const coversRoot = path.join(uploadsRoot, 'covers');
const booksRoot = path.join(uploadsRoot, 'books');
fs.mkdirSync(coversRoot, { recursive: true });
fs.mkdirSync(booksRoot, { recursive: true });

const allowedCoverTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const storage = multer.diskStorage({
  destination(req, file, callback) {
    callback(null, file.fieldname === 'cover' ? coversRoot : booksRoot);
  },
  filename(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `${crypto.randomBytes(16).toString('hex')}${extension}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024, files: 2 },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    const isCover = file.fieldname === 'cover'
      && allowedCoverTypes.has(file.mimetype)
      && ['.jpg', '.jpeg', '.png', '.webp'].includes(extension);
    const isPdf = file.fieldname === 'pdf'
      && file.mimetype === 'application/pdf'
      && extension === '.pdf';
    if (!isCover && !isPdf) return callback(new Error('Upload a JPG, PNG, or WebP cover and/or a PDF book.'));
    callback(null, true);
  },
});

function handleBookFiles(req, res, next) {
  upload.fields([{ name: 'cover', maxCount: 1 }, { name: 'pdf', maxCount: 1 }])(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}

function relativeUploadPath(file) {
  return file ? path.relative(__dirname, file.path).split(path.sep).join('/') : null;
}

async function removeUpload(relativePath) {
  if (!relativePath) return;
  const resolved = path.resolve(__dirname, relativePath);
  if (!resolved.startsWith(`${uploadsRoot}${path.sep}`)) return;
  try {
    await fs.promises.unlink(resolved);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(err);
  }
}

async function renderPdfCover(relativePdfPath, pageNumber = 1) {
  const pdfPath = path.resolve(__dirname, relativePdfPath);
  if (!pdfPath.startsWith(`${booksRoot}${path.sep}`))
    throw new Error('The uploaded PDF path is invalid.');
  const { createCanvas, DOMMatrix, ImageData, Path2D } = require('@napi-rs/canvas');
  globalThis.DOMMatrix = globalThis.DOMMatrix || DOMMatrix;
  globalThis.ImageData = globalThis.ImageData || ImageData;
  globalThis.Path2D = globalThis.Path2D || Path2D;
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const bytes = new Uint8Array(await fs.promises.readFile(pdfPath));
  const loadingTask = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
  try {
    const document = await loadingTask.promise;
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > document.numPages)
      throw new Error(`Choose a cover page between 1 and ${document.numPages}.`);
    const page = await document.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1400 / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const stride = Math.max(1, Math.floor(Math.sqrt((canvas.width * canvas.height) / 50000)));
    let visiblePixels = 0;
    let sampledPixels = 0;
    for (let y = 0; y < canvas.height; y += stride) {
      for (let x = 0; x < canvas.width; x += stride) {
        const offset = (y * canvas.width + x) * 4;
        sampledPixels += 1;
        if (pixels[offset] < 238 || pixels[offset + 1] < 238 || pixels[offset + 2] < 238)
          visiblePixels += 1;
      }
    }
    if (visiblePixels / sampledPixels < 0.004)
      return { blank: true, pageCount: document.numPages };
    return {
      blank: false,
      pageCount: document.numPages,
      image: await canvas.encode('png'),
    };
  } finally {
    await loadingTask.destroy();
  }
}

async function extractAndSaveCover(bookId, relativePdfPath, pageNumber = 1, replaceManual = false) {
  const [rows] = await db.execute(
    'SELECT cover_path, cover_source, cover_extraction_status, cover_page FROM ebooks WHERE id = ?',
    [bookId]
  );
  const current = rows[0];
  if (!current) throw new Error('Book not found.');
  if (current.cover_source === 'manual' && !replaceManual)
    return { status: 'skipped', message: 'A manually approved cover was preserved.' };
  if (current.cover_source === 'extracted'
    && current.cover_extraction_status === 'processed'
    && Number(current.cover_page) === pageNumber)
    return { status: 'skipped', message: `The cover is already extracted from page ${pageNumber}.` };
  try {
    const rendered = await renderPdfCover(relativePdfPath, pageNumber);
    if (rendered.blank) {
      await db.execute(
        `UPDATE ebooks SET cover_extraction_status = 'needs_selection',
          cover_page = ?, cover_page_count = ? WHERE id = ?`,
        [pageNumber, rendered.pageCount, bookId]
      );
      return {
        status: 'needs_selection',
        page_count: rendered.pageCount,
        message: 'This page appears blank. Select another page or upload a cover.',
      };
    }
    const filename = `${crypto.randomBytes(16).toString('hex')}.png`;
    const destination = path.join(coversRoot, filename);
    await fs.promises.writeFile(destination, rendered.image);
    const coverPath = path.relative(__dirname, destination).split(path.sep).join('/');
    try {
      await db.execute(
        `UPDATE ebooks SET cover_path = ?, cover_source = 'extracted',
          cover_extraction_status = 'processed', cover_page = ?, cover_page_count = ?
         WHERE id = ?`,
        [coverPath, pageNumber, rendered.pageCount, bookId]
      );
    } catch (err) {
      await removeUpload(coverPath);
      throw err;
    }
    if (current.cover_path && current.cover_source === 'extracted')
      await removeUpload(current.cover_path);
    if (current.cover_path && current.cover_source === 'manual' && replaceManual)
      await removeUpload(current.cover_path);
    return {
      status: 'processed',
      page_count: rendered.pageCount,
      cover_path: coverPath,
      message: `Cover extracted from page ${pageNumber}.`,
    };
  } catch (err) {
    console.error(err);
    await db.execute(
      `UPDATE ebooks SET cover_extraction_status = 'failed',
        cover_page = ?, cover_page_count = NULL WHERE id = ?`,
      [pageNumber, bookId]
    );
    return {
      status: 'failed',
      message: err.message.startsWith('Choose a cover page')
        ? err.message
        : 'The PDF could not be rendered. It may be encrypted or corrupted; upload a cover image instead.',
    };
  }
}

function parseBoolean(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function validatedUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function addBookLinks(connection, bookId, body) {
  const linkInputs = [
    ['read', 'Read online', body.read_url],
    ['borrow', 'Borrow', body.borrow_url],
    ['purchase', 'Purchase', body.purchase_url],
    ['preview', 'Preview', body.preview_url],
  ].filter(([, , url]) => url);
  return Promise.all(linkInputs.map(async ([type, label, value]) => {
    const url = validatedUrl(String(value).trim());
    if (!url) throw new Error(`Enter a valid URL for ${label.toLowerCase()}.`);
    await connection.execute(
      'INSERT INTO ebook_access_links (ebook_id, access_type, label, url, is_external) VALUES (?, ?, ?, ?, 1)',
      [bookId, type, label, url]
    );
  }));
}

function bookValues(body, files, existing = {}) {
  const title = String(body.title || '').trim();
  const authorName = String(body.author_name || '').trim();
  const price = Number(body.price || 0);
  const availableCopies = Number(body.available_copies || 1);
  const semester = body.semester ? Number(body.semester) : null;
  if (!title || !authorName) throw new Error('Title and author are required.');
  if (!Number.isFinite(price) || price < 0) throw new Error('Price must be zero or higher.');
  if (!Number.isInteger(availableCopies) || availableCopies < 1) throw new Error('Available copies must be at least 1.');
  if (semester !== null && (!Number.isInteger(semester) || semester < 1 || semester > 8))
    throw new Error('Semester must be between 1 and 8.');
  const categoryId = body.category_id ? Number(body.category_id) : null;
  const shelfId = body.shelf_id ? Number(body.shelf_id) : null;
  if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId < 1))
    throw new Error('Category is invalid.');
  if (shelfId !== null && (!Number.isInteger(shelfId) || shelfId < 1))
    throw new Error('Shelf is invalid.');
  const isFree = parseBoolean(body.is_free) || price === 0;
  const isPremium = parseBoolean(body.is_premium);
  return {
    title,
    authorName,
    summary: String(body.summary || '').trim(),
    price,
    categoryId,
    shelfId,
    language: String(body.language || 'English').trim(),
    format: String(body.format || 'PDF').trim(),
    educationLevel: String(body.education_level || '').trim() || null,
    classLevel: String(body.class_level || '').trim() || null,
    courseName: String(body.course_name || '').trim() || null,
    semester,
    isFree,
    isPremium,
    isRentable: parseBoolean(body.is_rentable),
    availableCopies,
    coverPath: relativeUploadPath(files.cover?.[0]) || existing.cover_path || null,
    coverSource: files.cover?.[0] ? 'manual' : (existing.cover_source || 'none'),
    coverExtractionStatus: files.cover?.[0] || (files.pdf?.[0] && existing.cover_source === 'manual')
      ? 'skipped'
      : files.pdf?.[0] ? 'not_started' : (existing.cover_extraction_status || 'not_started'),
    pdfPath: relativeUploadPath(files.pdf?.[0]) || existing.local_pdf_path || null,
    externalReadUrl: validatedUrl(String(body.read_url || '').trim()),
  };
}

function validateBookUrlInputs(body) {
  for (const field of ['read_url', 'borrow_url', 'purchase_url', 'preview_url']) {
    if (body[field] && !validatedUrl(String(body[field]).trim()))
      throw new Error(`Enter a valid URL for ${field.replace('_url', '').replace('_', ' ')}.`);
  }
}

router.get('/racks', async (_req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT r.id AS rack_id, r.code AS rack_code, r.name AS rack_name,
        r.description, r.sort_order AS rack_order,
        s.id AS shelf_id, s.code AS shelf_code, s.name AS shelf_name,
        s.sort_order AS shelf_order, COUNT(e.id) AS book_count
       FROM racks r
       LEFT JOIN shelves s ON s.rack_id = r.id
       LEFT JOIN ebooks e ON e.shelf_id = s.id
       GROUP BY r.id, s.id
       ORDER BY r.sort_order, s.sort_order`
    );
    const racks = new Map();
    for (const row of rows) {
      if (!racks.has(row.rack_id)) {
        racks.set(row.rack_id, {
          id: row.rack_id,
          code: row.rack_code,
          name: row.rack_name,
          description: row.description,
          shelves: [],
        });
      }
      if (row.shelf_id) {
        racks.get(row.rack_id).shelves.push({
          id: row.shelf_id,
          code: row.shelf_code,
          name: row.shelf_name,
          book_count: Number(row.book_count),
        });
      }
    }
    res.json([...racks.values()]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load library racks' });
  }
});

router.get('/me/bookshelf', authMiddleware, async (req, res) => {
  try {
    const [favorites] = await db.execute(
      'SELECT ebook_id FROM book_favorites WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    const [savedBooks] = await db.execute(
      'SELECT ebook_id FROM saved_books WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    const [rentals] = await db.execute(
      `SELECT id, ebook_id, status, started_at, due_at, returned_at,
        CASE WHEN status = 'active' AND due_at < UTC_TIMESTAMP() THEN 'overdue' ELSE status END AS display_status
       FROM book_rentals WHERE user_id = ? ORDER BY started_at DESC`,
      [req.user.id]
    );
    const [progress] = await db.execute(
      `SELECT rp.ebook_id, rp.current_page, rp.total_pages, rp.progress_percent,
        rp.chapter_id, rp.position_percent, rp.updated_at, ch.title AS chapter_title
       FROM reading_progress rp LEFT JOIN book_chapters ch ON ch.id = rp.chapter_id
       WHERE rp.user_id = ? ORDER BY rp.updated_at DESC`,
      [req.user.id]
    );
    const [readingHistory] = await db.execute(
      `SELECT e.id AS ebook_id, e.title, e.author_name, e.cover_path, e.category_id,
        c.name AS category_name, MAX(a.created_at) AS last_read_at,
        COUNT(*) AS activity_count
       FROM ebook_activity a
       JOIN ebooks e ON e.id = a.ebook_id
       LEFT JOIN categories c ON c.id = e.category_id
       WHERE a.user_id = ? AND a.action IN ('read', 'download', 'view')
         AND (e.is_written_book = 0 OR (e.publication_status = 'approved' AND e.visibility = 'public'))
       GROUP BY e.id ORDER BY last_read_at DESC LIMIT 30`,
      [req.user.id]
    );
    res.json({
      favorite_ids: favorites.map(row => row.ebook_id),
      saved_ids: savedBooks.map(row => row.ebook_id),
      rentals,
      progress,
      reading_history: readingHistory,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load your bookshelf' });
  }
});

router.post('/me/favorites/:bookId', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.bookId))
    return res.status(400).json({ error: 'Book id is invalid' });
  try {
    const [result] = await db.execute(
      'INSERT IGNORE INTO book_favorites (user_id, ebook_id) VALUES (?, ?)',
      [req.user.id, req.params.bookId]
    );
    if (result.affectedRows) {
      await db.execute(
        'INSERT INTO ebook_activity (user_id, ebook_id, action) VALUES (?, ?, ?)',
        [req.user.id, req.params.bookId, 'favorite']
      );
    }
    res.status(result.affectedRows ? 201 : 200).json({ message: 'Favorite saved' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not add favorite' });
  }
});

router.delete('/me/favorites/:bookId', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.bookId))
    return res.status(400).json({ error: 'Book id is invalid' });
  try {
    const [result] = await db.execute(
      'DELETE FROM book_favorites WHERE user_id = ? AND ebook_id = ?',
      [req.user.id, req.params.bookId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Favorite not found' });
    res.json({ message: 'Removed from favorites' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not remove favorite' });
  }
});

router.post('/me/saved/:bookId', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.bookId))
    return res.status(400).json({ error: 'Book id is invalid' });
  try {
    const [result] = await db.execute(
      `INSERT IGNORE INTO saved_books (user_id, ebook_id)
       SELECT ?, id FROM ebooks WHERE id = ?
         AND (is_written_book = 0 OR (publication_status = 'approved' AND visibility = 'public'))`,
      [req.user.id, req.params.bookId]
    );
    if (!result.affectedRows) {
      const [existing] = await db.execute(
        'SELECT ebook_id FROM saved_books WHERE user_id = ? AND ebook_id = ?',
        [req.user.id, req.params.bookId]
      );
      if (!existing.length) return res.status(404).json({ error: 'Book not found' });
    }
    res.status(result.affectedRows ? 201 : 200).json({ message: 'Book saved for later' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save this book' });
  }
});

router.delete('/me/saved/:bookId', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.bookId))
    return res.status(400).json({ error: 'Book id is invalid' });
  try {
    const [result] = await db.execute(
      'DELETE FROM saved_books WHERE user_id = ? AND ebook_id = ?',
      [req.user.id, req.params.bookId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Saved book not found' });
    res.json({ message: 'Book removed from Save for Later' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not remove saved book' });
  }
});

router.post('/me/borrowings/:bookId', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.bookId))
    return res.status(400).json({ error: 'Book id is invalid' });
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [books] = await connection.execute(
      'SELECT id, is_rentable, available_copies FROM ebooks WHERE id = ? FOR UPDATE',
      [req.params.bookId]
    );
    const book = books[0];
    if (!book) {
      await connection.rollback();
      return res.status(404).json({ error: 'Book not found' });
    }
    if (!book.is_rentable) {
      await connection.rollback();
      return res.status(400).json({ error: 'This book is not available for in-app borrowing' });
    }
    const [activeRentals] = await connection.execute(
      `SELECT COUNT(*) AS count FROM book_rentals
       WHERE ebook_id = ? AND status = 'active' AND due_at > UTC_TIMESTAMP()`,
      [book.id]
    );
    if (Number(activeRentals[0].count) >= book.available_copies) {
      await connection.rollback();
      return res.status(409).json({ error: 'All copies are currently borrowed' });
    }
    const [userRentals] = await connection.execute(
      `SELECT id FROM book_rentals
       WHERE ebook_id = ? AND user_id = ? AND status = 'active' AND due_at > UTC_TIMESTAMP()`,
      [book.id, req.user.id]
    );
    if (userRentals.length) {
      await connection.rollback();
      return res.status(409).json({ error: 'You already have this book borrowed' });
    }
    const [result] = await connection.execute(
      `INSERT INTO book_rentals (user_id, ebook_id, due_at)
       VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY))`,
      [req.user.id, book.id]
    );
    await connection.execute(
      'INSERT INTO ebook_activity (user_id, ebook_id, action) VALUES (?, ?, ?)',
      [req.user.id, book.id, 'borrow']
    );
    await connection.commit();
    res.status(201).json({ id: result.insertId, message: 'Borrowed for 30 days' });
  } catch (err) {
    if (connection) await connection.rollback();
    console.error(err);
    res.status(500).json({ error: 'Could not borrow this book' });
  } finally {
    if (connection) connection.release();
  }
});

router.post('/me/borrowings/:rentalId/return', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.rentalId))
    return res.status(400).json({ error: 'Borrowing id is invalid' });
  try {
    const [result] = await db.execute(
      `UPDATE book_rentals SET status = 'returned', returned_at = UTC_TIMESTAMP()
       WHERE id = ? AND user_id = ? AND status = 'active'`,
      [req.params.rentalId, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Active borrowing not found' });
    res.json({ message: 'Book returned' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not return this book' });
  }
});

router.put('/me/progress/:bookId', authMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.bookId))
    return res.status(400).json({ error: 'Book id is invalid' });
  const currentPage = Number(req.body?.current_page);
  const totalPages = req.body?.total_pages == null ? null : Number(req.body.total_pages);
  const progress = Number(req.body?.progress_percent);
  const position = Number(req.body?.position_percent ?? req.body?.progress_percent ?? 0);
  const chapterId = req.body?.chapter_id == null ? null : Number(req.body.chapter_id);
  if (!Number.isInteger(currentPage) || currentPage < 0
    || (totalPages !== null && (!Number.isInteger(totalPages) || totalPages < 1 || currentPage > totalPages))
    || !Number.isFinite(progress) || progress < 0 || progress > 100
    || !Number.isFinite(position) || position < 0 || position > 100
    || (chapterId !== null && (!Number.isInteger(chapterId) || chapterId < 1)))
    return res.status(400).json({ error: 'Reading progress is invalid' });
  try {
    const [books] = await db.execute(
      `SELECT author_id, is_written_book, visibility, publication_status, is_premium
       FROM ebooks WHERE id = ?`,
      [req.params.bookId]
    );
    const book = books[0];
    if (!book) return res.status(404).json({ error: 'Book not found' });
    const isOwner = Number(book.author_id) === Number(req.user.id);
    if (book.is_written_book && !isOwner
      && (book.visibility !== 'public' || book.publication_status !== 'approved'))
      return res.status(404).json({ error: 'Book not found' });
    if (book.is_premium && !isOwner && !(await hasPremiumAccess(req.user.id)))
      return res.status(403).json({ error: 'KitabGhar Premium is required to save reading progress' });
    if (chapterId !== null) {
      const [chapters] = await db.execute(
        'SELECT id FROM book_chapters WHERE id = ? AND ebook_id = ?',
        [chapterId, req.params.bookId]
      );
      if (!chapters.length) return res.status(400).json({ error: 'Chapter does not belong to this book' });
    }
    const [previousProgress] = await db.execute(
      'SELECT ebook_id FROM reading_progress WHERE user_id = ? AND ebook_id = ?',
      [req.user.id, req.params.bookId]
    );
    await db.execute(
      `INSERT INTO reading_progress
        (user_id, ebook_id, current_page, total_pages, progress_percent, chapter_id, position_percent)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE current_page = VALUES(current_page),
         total_pages = VALUES(total_pages), progress_percent = VALUES(progress_percent),
         chapter_id = VALUES(chapter_id), position_percent = VALUES(position_percent)`,
      [req.user.id, req.params.bookId, currentPage, totalPages, progress, chapterId, position]
    );
    if (progress >= 100) {
      await db.execute(
        'INSERT IGNORE INTO completed_books (user_id, ebook_id, completed_at) VALUES (?, ?, UTC_TIMESTAMP())',
        [req.user.id, req.params.bookId]
      );
    }
    if (!previousProgress.length) {
      await db.execute(
        'INSERT INTO ebook_activity (user_id, ebook_id, action) VALUES (?, ?, ?)',
        [req.user.id, req.params.bookId, 'read']
      );
    }
    res.json({ message: 'Reading progress saved' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save reading progress' });
  }
});

router.get('/books/:bookId/file', authMiddleware, async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT file_path, local_pdf_path, is_free, is_premium, price, author_id FROM ebooks WHERE id = ?',
      [req.params.bookId]
    );
    const book = rows[0];
    if (!book) return res.status(404).json({ error: 'Book not found' });
    if (book.is_premium && Number(book.author_id) !== Number(req.user.id)
      && !(await hasPremiumAccess(req.user.id)))
      return res.status(403).json({ error: 'An active Premium plan or trial is required for this book' });
    if (!book.is_free && Number(book.price) > 0) {
      const [rentals] = await db.execute(
        `SELECT id FROM book_rentals WHERE user_id = ? AND ebook_id = ?
         AND status = 'active' AND due_at > UTC_TIMESTAMP() LIMIT 1`,
        [req.user.id, req.params.bookId]
      );
      if (!rentals.length) return res.status(403).json({ error: 'Borrow this book or use its purchase link first' });
    }
    const relativePath = book.local_pdf_path;
    if (relativePath) {
      const filePath = path.resolve(__dirname, relativePath);
      if (!filePath.startsWith(`${uploadsRoot}${path.sep}`))
        return res.status(400).json({ error: 'Book file path is invalid' });
      if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Book file is missing' });
      await db.execute(
        'INSERT INTO ebook_activity (user_id, ebook_id, action) VALUES (?, ?, ?)',
        [req.user.id, req.params.bookId, 'read']
      );
      res.type('application/pdf');
      if (req.query.download === '1') res.attachment(path.basename(filePath));
      return res.sendFile(filePath);
    }
    if (/^https?:\/\//i.test(book.file_path)) return res.redirect(book.file_path);
    res.status(404).json({ error: 'No readable PDF is available for this book' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not open this book' });
  }
});

router.get('/admin/users', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name, email, role FROM users ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load users' });
  }
});

router.put('/admin/users/:userId/role', authMiddleware, adminMiddleware, async (req, res) => {
  const { role } = req.body || {};
  if (!['user', 'author', 'admin'].includes(role))
    return res.status(400).json({ error: 'Role must be user, author, or admin' });
  if (Number(req.params.userId) === Number(req.user.id) && role !== 'admin')
    return res.status(400).json({ error: 'You cannot remove your own admin access' });
  try {
    const [result] = await db.execute('UPDATE users SET role = ? WHERE id = ?', [role, req.params.userId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'User not found' });
    res.json({ message: 'User role updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update user role' });
  }
});

router.get('/admin/borrowings', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT br.id, br.user_id, u.name AS user_name, u.email,
        br.ebook_id, e.title, br.status, br.started_at, br.due_at, br.returned_at,
        CASE WHEN br.status = 'active' AND br.due_at < UTC_TIMESTAMP() THEN 'overdue' ELSE br.status END AS display_status
       FROM book_rentals br
       JOIN users u ON u.id = br.user_id
       JOIN ebooks e ON e.id = br.ebook_id
       ORDER BY br.started_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load borrowings' });
  }
});

router.put('/admin/borrowings/:rentalId', authMiddleware, adminMiddleware, async (req, res) => {
  if (!/^\d+$/.test(req.params.rentalId))
    return res.status(400).json({ error: 'Borrowing id is invalid' });
  const { status, due_at: dueAt } = req.body || {};
  if (status && !['active', 'returned', 'cancelled'].includes(status))
    return res.status(400).json({ error: 'Borrowing status is invalid' });
  if (dueAt && Number.isNaN(Date.parse(dueAt)))
    return res.status(400).json({ error: 'Due date is invalid' });
  try {
    const fields = [];
    const values = [];
    if (status) {
      fields.push('status = ?');
      values.push(status);
      if (status === 'returned') fields.push('returned_at = UTC_TIMESTAMP()');
    }
    if (dueAt) {
      fields.push('due_at = ?');
      values.push(dueAt);
    }
    if (!fields.length) return res.status(400).json({ error: 'No borrowing changes supplied' });
    values.push(req.params.rentalId);
    const [result] = await db.execute(
      `UPDATE book_rentals SET ${fields.join(', ')} WHERE id = ?`,
      values
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Borrowing not found' });
    res.json({ message: 'Borrowing updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update borrowing' });
  }
});

router.post('/admin/books', authMiddleware, adminMiddleware, handleBookFiles, async (req, res) => {
  const files = req.files || {};
  let connection;
  try {
    validateBookUrlInputs(req.body);
    const values = bookValues(req.body, files);
    if (values.isRentable && !values.pdfPath)
      throw new Error('Upload a PDF before making the book available for in-app borrowing.');
    if (!values.pdfPath && !values.externalReadUrl) {
      await removeUpload(relativeUploadPath(files.cover?.[0]));
      return res.status(400).json({ error: 'Upload a PDF or provide a read URL.' });
    }
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `INSERT INTO ebooks
        (title, summary, price, file_path, author_id, author_name, category_id, shelf_id,
         language, format, cover_path, local_pdf_path, education_level, class_level,
         course_name, semester, is_free, is_rentable, is_premium, available_copies,
         cover_source, cover_extraction_status)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [values.title, values.summary, values.price, values.externalReadUrl || values.pdfPath || '',
        values.authorName, values.categoryId, values.shelfId, values.language, values.format,
        values.coverPath, values.pdfPath, values.educationLevel, values.classLevel,
        values.courseName, values.semester, values.isFree ? 1 : 0,
        values.isRentable ? 1 : 0, values.isPremium ? 1 : 0, values.availableCopies,
        values.coverSource, values.coverExtractionStatus]
    );
    await addBookLinks(connection, result.insertId, req.body);
    await connection.commit();
    let coverExtraction = null;
    if (files.pdf?.[0]) {
      coverExtraction = values.coverSource === 'manual'
        ? { status: 'skipped', message: 'The manually uploaded cover was preserved.' }
        : await extractAndSaveCover(result.insertId, values.pdfPath);
    }
    res.status(201).json({ id: result.insertId, message: 'Book added to the library', cover_extraction: coverExtraction });
  } catch (err) {
    if (connection) await connection.rollback();
    await removeUpload(relativeUploadPath(files.cover?.[0]));
    await removeUpload(relativeUploadPath(files.pdf?.[0]));
    if (err.message.startsWith('Enter a valid URL') || err.message.startsWith('Title and author')
      || err.message.startsWith('Price') || err.message.startsWith('Available copies')
      || err.message.startsWith('Semester') || err.message.startsWith('Category')
      || err.message.startsWith('Shelf') || err.message.startsWith('Upload a PDF'))
      return res.status(400).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Could not add book' });
  } finally {
    if (connection) connection.release();
  }
});

router.put('/admin/books/:bookId', authMiddleware, adminMiddleware, handleBookFiles, async (req, res) => {
  const files = req.files || {};
  let connection;
  try {
    validateBookUrlInputs(req.body);
    const [existingRows] = await db.execute(
      `SELECT cover_path, local_pdf_path, cover_source, cover_extraction_status
       FROM ebooks WHERE id = ?`,
      [req.params.bookId]
    );
    if (!existingRows[0]) {
      await removeUpload(relativeUploadPath(files.cover?.[0]));
      await removeUpload(relativeUploadPath(files.pdf?.[0]));
      return res.status(404).json({ error: 'Book not found' });
    }
    const existing = existingRows[0];
    const values = bookValues(req.body, files, existing);
    if (values.isRentable && !values.pdfPath)
      throw new Error('Upload a PDF before making the book available for in-app borrowing.');
    if (!values.pdfPath && !values.externalReadUrl) {
      await removeUpload(relativeUploadPath(files.cover?.[0]));
      await removeUpload(relativeUploadPath(files.pdf?.[0]));
      return res.status(400).json({ error: 'Upload a PDF or provide a read URL.' });
    }
    connection = await db.getConnection();
    await connection.beginTransaction();
    await connection.execute(
      `UPDATE ebooks SET title = ?, summary = ?, price = ?, file_path = ?,
        author_name = ?, category_id = ?, shelf_id = ?, language = ?, format = ?,
        cover_path = ?, local_pdf_path = ?, education_level = ?, class_level = ?,
        course_name = ?, semester = ?, is_free = ?, is_rentable = ?, is_premium = ?,
        available_copies = ?, cover_source = ?, cover_extraction_status = ?
       WHERE id = ?`,
      [values.title, values.summary, values.price, values.externalReadUrl || values.pdfPath || '',
        values.authorName, values.categoryId, values.shelfId, values.language, values.format,
        values.coverPath, values.pdfPath, values.educationLevel, values.classLevel,
        values.courseName, values.semester, values.isFree ? 1 : 0,
        values.isRentable ? 1 : 0, values.isPremium ? 1 : 0, values.availableCopies,
        values.coverSource, values.coverExtractionStatus, req.params.bookId]
    );
    await connection.execute('DELETE FROM ebook_access_links WHERE ebook_id = ?', [req.params.bookId]);
    await addBookLinks(connection, req.params.bookId, req.body);
    await connection.commit();
    if (files.cover?.[0]) await removeUpload(existing.cover_path);
    if (files.pdf?.[0]) await removeUpload(existing.local_pdf_path);
    let coverExtraction = null;
    if (files.pdf?.[0]) {
      coverExtraction = values.coverSource === 'manual' && !files.cover?.[0]
        ? { status: 'skipped', message: 'The manually approved cover was preserved.' }
        : await extractAndSaveCover(req.params.bookId, values.pdfPath);
    }
    res.json({ message: 'Book updated', cover_extraction: coverExtraction });
  } catch (err) {
    if (connection) await connection.rollback();
    await removeUpload(relativeUploadPath(files.cover?.[0]));
    await removeUpload(relativeUploadPath(files.pdf?.[0]));
    if (err.message.startsWith('Enter a valid URL') || err.message.startsWith('Title and author')
      || err.message.startsWith('Price') || err.message.startsWith('Available copies')
      || err.message.startsWith('Semester') || err.message.startsWith('Category')
      || err.message.startsWith('Shelf') || err.message.startsWith('Upload a PDF'))
      return res.status(400).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Could not update book' });
  } finally {
    if (connection) connection.release();
  }
});

router.post('/admin/books/:bookId/extract-cover', authMiddleware, adminMiddleware, async (req, res) => {
  const pageNumber = req.body?.page_number == null ? 1 : Number(req.body.page_number);
  const replaceManual = parseBoolean(req.body?.replace_manual);
  if (!Number.isInteger(pageNumber) || pageNumber < 1)
    return res.status(400).json({ error: 'Cover page must be a positive whole number.' });
  try {
    const [rows] = await db.execute(
      'SELECT local_pdf_path, cover_source FROM ebooks WHERE id = ?',
      [req.params.bookId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Book not found' });
    if (!rows[0].local_pdf_path)
      return res.status(400).json({ error: 'Upload a PDF before extracting its cover.' });
    if (rows[0].cover_source === 'manual' && !replaceManual)
      return res.status(409).json({ error: 'A manually approved cover exists. Confirm replacement to continue.' });
    const result = await extractAndSaveCover(
      req.params.bookId,
      rows[0].local_pdf_path,
      pageNumber,
      replaceManual
    );
    if (result.status === 'needs_selection') return res.json(result);
    if (result.status !== 'processed')
      return res.status(422).json({ error: result.message, status: result.status });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not extract a cover from this PDF' });
  }
});

router.delete('/admin/books/:bookId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT cover_path, local_pdf_path FROM ebooks WHERE id = ?', [req.params.bookId]);
    if (!rows[0]) return res.status(404).json({ error: 'Book not found' });
    await db.execute('DELETE FROM ebooks WHERE id = ?', [req.params.bookId]);
    await removeUpload(rows[0].cover_path);
    await removeUpload(rows[0].local_pdf_path);
    res.json({ message: 'Book removed' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete book' });
  }
});

router.get('/admin/structure', authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const [racks] = await db.query('SELECT id, code, name, description, sort_order FROM racks ORDER BY sort_order');
    const [shelves] = await db.query('SELECT id, rack_id, code, name, sort_order FROM shelves ORDER BY rack_id, sort_order');
    const [categories] = await db.query('SELECT id, name FROM categories ORDER BY name');
    res.json({ racks, shelves, categories });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load library structure' });
  }
});

router.post('/admin/racks', authMiddleware, adminMiddleware, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  if (!name) return res.status(400).json({ error: 'Rack name is required' });
  const code = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const [result] = await db.execute(
      'INSERT INTO racks (code, name, description, sort_order) VALUES (?, ?, ?, ?)',
      [code, name, description, Number(req.body?.sort_order) || 0]
    );
    res.status(201).json({ id: result.insertId, message: 'Rack created' });
  } catch (err) {
    console.error(err);
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
      .json({ error: err.code === 'ER_DUP_ENTRY' ? 'A rack with that name already exists' : 'Could not create rack' });
  }
});

router.put('/admin/racks/:rackId', authMiddleware, adminMiddleware, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Rack name is required' });
  const code = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const [result] = await db.execute(
      'UPDATE racks SET code = ?, name = ?, description = ?, sort_order = ? WHERE id = ?',
      [code, name, String(req.body?.description || '').trim(), Number(req.body?.sort_order) || 0, req.params.rackId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Rack not found' });
    res.json({ message: 'Rack updated' });
  } catch (err) {
    console.error(err);
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
      .json({ error: err.code === 'ER_DUP_ENTRY' ? 'A rack with that name already exists' : 'Could not update rack' });
  }
});

router.delete('/admin/racks/:rackId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [result] = await db.execute('DELETE FROM racks WHERE id = ?', [req.params.rackId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Rack not found' });
    res.json({ message: 'Rack deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete rack' });
  }
});

router.post('/admin/shelves', authMiddleware, adminMiddleware, async (req, res) => {
  const { rack_id: rackId, name } = req.body || {};
  if (!rackId || !String(name || '').trim())
    return res.status(400).json({ error: 'Rack and shelf name are required' });
  const shelfName = String(name).trim();
  const code = shelfName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const [result] = await db.execute(
      'INSERT INTO shelves (rack_id, code, name, sort_order) VALUES (?, ?, ?, ?)',
      [rackId, code, shelfName, Number(req.body?.sort_order) || 0]
    );
    res.status(201).json({ id: result.insertId, message: 'Shelf created' });
  } catch (err) {
    console.error(err);
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
      .json({ error: err.code === 'ER_DUP_ENTRY' ? 'That shelf already exists in this rack' : 'Could not create shelf' });
  }
});

router.put('/admin/shelves/:shelfId', authMiddleware, adminMiddleware, async (req, res) => {
  const { rack_id: rackId, name } = req.body || {};
  if (!rackId || !String(name || '').trim())
    return res.status(400).json({ error: 'Rack and shelf name are required' });
  const shelfName = String(name).trim();
  const code = shelfName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const [result] = await db.execute(
      'UPDATE shelves SET rack_id = ?, code = ?, name = ?, sort_order = ? WHERE id = ?',
      [rackId, code, shelfName, Number(req.body?.sort_order) || 0, req.params.shelfId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Shelf not found' });
    res.json({ message: 'Shelf updated' });
  } catch (err) {
    console.error(err);
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
      .json({ error: err.code === 'ER_DUP_ENTRY' ? 'That shelf already exists in this rack' : 'Could not update shelf' });
  }
});

router.delete('/admin/shelves/:shelfId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [result] = await db.execute('DELETE FROM shelves WHERE id = ?', [req.params.shelfId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Shelf not found' });
    res.json({ message: 'Shelf deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete shelf' });
  }
});

router.post('/admin/categories', authMiddleware, adminMiddleware, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required' });
  try {
    const [result] = await db.execute('INSERT INTO categories (name) VALUES (?)', [name]);
    res.status(201).json({ id: result.insertId, message: 'Category created' });
  } catch (err) {
    console.error(err);
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
      .json({ error: err.code === 'ER_DUP_ENTRY' ? 'That category already exists' : 'Could not create category' });
  }
});

router.put('/admin/categories/:categoryId', authMiddleware, adminMiddleware, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required' });
  try {
    const [result] = await db.execute(
      'UPDATE categories SET name = ? WHERE id = ?',
      [name, req.params.categoryId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Category not found' });
    res.json({ message: 'Category updated' });
  } catch (err) {
    console.error(err);
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
      .json({ error: err.code === 'ER_DUP_ENTRY' ? 'That category already exists' : 'Could not update category' });
  }
});

router.delete('/admin/categories/:categoryId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [result] = await db.execute('DELETE FROM categories WHERE id = ?', [req.params.categoryId]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Category not found' });
    res.json({ message: 'Category deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete category' });
  }
});

module.exports = router;
