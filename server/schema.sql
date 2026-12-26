CREATE DATABASE IF NOT EXISTS kitabghar;
USE kitabghar;
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role ENUM('user','author','admin') NOT NULL DEFAULT 'user'
);
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS ebooks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  summary TEXT,
  price DECIMAL(8,2) NOT NULL DEFAULT 0,
  file_path VARCHAR(255) NOT NULL,
  author_id INT NOT NULL,
  category_id INT,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  ebook_id INT NOT NULL,
  rating TINYINT NOT NULL,
  comment VARCHAR(500),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE,
  UNIQUE KEY one_review_per_book (user_id, ebook_id),
  CHECK (rating BETWEEN 1 AND 5)
);
INSERT IGNORE INTO categories (name) VALUES
  ('Fiction'), ('Science'), ('History'), ('Story'), ('Biography'), ('Poetry'),
  ('Philosophy'), ('Mystery'), ('Adventure'), ('Fantasy'), ('Romance'), ('Drama'),
  ('Children''s Books'), ('Horror'), ('Science Fiction'), ('Self-Help'), ('Religion'),
  ('Education'), ('Classics'), ('Memoir'), ('Short Stories');

CREATE TABLE IF NOT EXISTS catalog_books (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  author_name VARCHAR(150) NOT NULL,
  summary TEXT NOT NULL,
  category_id INT NOT NULL,
  access_links JSON NOT NULL,
  UNIQUE KEY one_catalog_entry_per_author (title, author_name),
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

INSERT IGNORE INTO catalog_books (title, author_name, summary, category_id, access_links)
SELECT seed.title, seed.author_name, seed.summary, categories.id,
  JSON_ARRAY(
    JSON_OBJECT('label', 'Read free on Project Gutenberg', 'type', 'read',
      'url', CONCAT('https://www.gutenberg.org/ebooks/', seed.gutenberg_id)),
    JSON_OBJECT('label', 'Find to borrow on Open Library', 'type', 'borrow',
      'url', CONCAT('https://openlibrary.org/search?q=', REPLACE(CONCAT(seed.title, ' ', seed.author_name), ' ', '+'))),
    JSON_OBJECT('label', 'Search Internet Archive', 'type', 'borrow',
      'url', CONCAT('https://archive.org/search?query=', REPLACE(CONCAT(seed.title, ' ', seed.author_name), ' ', '+'))),
    JSON_OBJECT('label', 'Search Google Books', 'type', 'preview',
      'url', CONCAT('https://books.google.com/books?q=', REPLACE(CONCAT(seed.title, ' ', seed.author_name), ' ', '+'))),
    JSON_OBJECT('label', 'Search National Digital Library of India', 'type', 'preview',
      'url', 'https://ndl.iitkgp.ac.in/'),
    JSON_OBJECT('label', 'Search Amazon India', 'type', 'buy',
      'url', CONCAT('https://www.amazon.in/s?k=', REPLACE(CONCAT(seed.title, ' ', seed.author_name), ' ', '+')))
  )
FROM (
  SELECT 'Aesop''s Fables' AS title, 'Aesop' AS author_name, 'Classic short fables and moral tales passed down through generations.' AS summary, 'Story' AS category_name, 21 AS gutenberg_id
  UNION ALL SELECT 'The Republic', 'Plato', 'A foundational dialogue on justice, society, and the ideal state.', 'Philosophy', 1497
  UNION ALL SELECT 'Narrative of the Life of Frederick Douglass', 'Frederick Douglass', 'Frederick Douglass recounts his life and journey to freedom.', 'Biography', 23
  UNION ALL SELECT 'Leaves of Grass', 'Walt Whitman', 'A landmark collection celebrating nature, democracy, and human life.', 'Poetry', 1322
  UNION ALL SELECT 'On the Origin of Species', 'Charles Darwin', 'Darwin presents his influential account of evolution by natural selection.', 'Science', 2009
  UNION ALL SELECT 'A Tale of Two Cities', 'Charles Dickens', 'A historical novel set in London and Paris during the French Revolution.', 'History', 98
  UNION ALL SELECT 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 'Fourteen detective stories featuring Sherlock Holmes and Dr. Watson.', 'Mystery', 1661
  UNION ALL SELECT 'The Time Machine', 'H. G. Wells', 'A Victorian inventor travels far into the future in a time machine.', 'Science Fiction', 35
  UNION ALL SELECT 'Alice''s Adventures in Wonderland', 'Lewis Carroll', 'Alice follows a white rabbit into a wonderfully strange world.', 'Fantasy', 11
  UNION ALL SELECT 'Pride and Prejudice', 'Jane Austen', 'Elizabeth Bennet and Mr. Darcy navigate first impressions and family life.', 'Romance', 1342
  UNION ALL SELECT 'Dracula', 'Bram Stoker', 'A gothic tale told through journals and letters as a mysterious count arrives in England.', 'Horror', 345
  UNION ALL SELECT 'The Wonderful Wizard of Oz', 'L. Frank Baum', 'Dorothy and her friends travel through Oz in search of home and courage.', 'Children''s Books', 55
  UNION ALL SELECT 'Moby-Dick', 'Herman Melville', 'Ishmael joins Captain Ahab on the Pequod voyage after a great white whale.', 'Adventure', 2701
  UNION ALL SELECT 'The Yellow Wallpaper', 'Charlotte Perkins Gilman', 'A short story about a woman''s isolation and her fixation on a room''s wallpaper.', 'Short Stories', 1952
  UNION ALL SELECT 'The Importance of Being Earnest', 'Oscar Wilde', 'A witty comedy of mistaken identities, courtship, and social conventions.', 'Drama', 844
  UNION ALL SELECT 'As a Man Thinketh', 'James Allen', 'A short reflection on thought, character, and personal habits.', 'Self-Help', 4507
  UNION ALL SELECT 'The Dhammapada', 'Translated by F. Max Müller', 'A classic collection of Buddhist teachings and reflections.', 'Religion', 2017
  UNION ALL SELECT 'The Montessori Method', 'Maria Montessori', 'Maria Montessori describes an educational approach centered on children learning through activity.', 'Education', 39863
  UNION ALL SELECT 'The Autobiography of Benjamin Franklin', 'Benjamin Franklin', 'Benjamin Franklin reflects on his early life, work, and public service.', 'Memoir', 20203
  UNION ALL SELECT 'Jane Eyre', 'Charlotte Bronte', 'Jane Eyre seeks independence, belonging, and love while making her own way in the world.', 'Fiction', 1260
  UNION ALL SELECT 'Great Expectations', 'Charles Dickens', 'Pip''s coming-of-age story explores ambition, loyalty, and personal change.', 'Classics', 1400
) AS seed
JOIN categories ON categories.name = seed.category_name;
