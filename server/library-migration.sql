USE kitabghar;

CREATE TABLE IF NOT EXISTS racks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  sort_order SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shelves (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rack_id INT NOT NULL,
  code VARCHAR(80) NOT NULL,
  name VARCHAR(150) NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  UNIQUE KEY one_shelf_code_per_rack (rack_id, code),
  UNIQUE KEY one_shelf_name_per_rack (rack_id, name),
  FOREIGN KEY (rack_id) REFERENCES racks(id) ON DELETE CASCADE
);

INSERT IGNORE INTO racks (code, name, description, sort_order) VALUES
  ('primary', 'Primary Education', 'Class 1-5 learning books and activities.', 1),
  ('secondary', 'Secondary Education', 'Class 6-10 textbooks, references, and board preparation.', 2),
  ('higher-secondary', 'Higher Secondary Education', 'Class 11-12 books across science, commerce, and humanities.', 3),
  ('college', 'College and University', 'Year-wise and semester-wise college books across degree programs.', 4),
  ('competitive', 'Competitive Examinations', 'Preparation books for entrance and government examinations.', 5),
  ('technology', 'Programming and Technology', 'Programming, software, data, and security books.', 6),
  ('literature', 'Fiction and Literature', 'Novels, poetry, stories, and literary works.', 7),
  ('personal-development', 'General Knowledge and Personal Development', 'Knowledge, wellbeing, business, and personal growth.', 8);

INSERT IGNORE INTO shelves (rack_id, code, name, sort_order)
SELECT racks.id, CONCAT(racks.code, '-', LPAD(shelf_names.sort_order, 2, '0')),
  shelf_names.name, shelf_names.sort_order
FROM racks
JOIN JSON_TABLE(
  CASE racks.code
    WHEN 'primary' THEN JSON_ARRAY(
      'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
      'Mathematics', 'English', 'Hindi', 'Environmental Studies (EVS)',
      'General Knowledge', 'Story Books', 'Drawing and Activity Books'
    )
    WHEN 'secondary' THEN JSON_ARRAY(
      'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10',
      'Mathematics', 'Science', 'Social Science', 'English', 'Hindi',
      'Computer Science', 'Reference Books', 'NCERT and Board Exam Books'
    )
    WHEN 'higher-secondary' THEN JSON_ARRAY(
      'Science Stream (PCM)', 'Science Stream (PCB)', 'Commerce Stream',
      'Arts and Humanities Stream', 'Mathematics', 'Physics', 'Chemistry',
      'Biology', 'Accountancy', 'Economics', 'Business Studies', 'History',
      'Political Science', 'Geography'
    )
    WHEN 'college' THEN JSON_ARRAY(
      '1st Year - Semester 1', '1st Year - Semester 2',
      '2nd Year - Semester 3', '2nd Year - Semester 4',
      '3rd Year - Semester 5', '3rd Year - Semester 6',
      '4th Year - Semester 7', '4th Year - Semester 8',
      'Computer Science and Engineering',
      'Artificial Intelligence and Machine Learning',
      'Mechanical Engineering', 'Civil Engineering', 'Electrical Engineering',
      'Electronics and Communication', 'BBA and MBA', 'BCA and MCA',
      'BA, BSc and BCom'
    )
    WHEN 'competitive' THEN JSON_ARRAY(
      'UPSC', 'SSC', 'Railway', 'Banking', 'GATE', 'JEE', 'NEET', 'CAT',
      'Government Job Exams', 'General Knowledge and Current Affairs'
    )
    WHEN 'technology' THEN JSON_ARRAY(
      'Python', 'Java', 'C and C++', 'JavaScript', 'HTML and CSS', 'React.js',
      'Node.js', 'Database and SQL', 'Data Structures and Algorithms',
      'Artificial Intelligence', 'Machine Learning', 'Deep Learning',
      'Cyber Security', 'Web Development'
    )
    WHEN 'literature' THEN JSON_ARRAY(
      'Novels', 'Hindi Literature', 'English Literature', 'Poetry',
      'Short Stories', 'Comics and Graphic Novels', 'Mystery and Thriller',
      'Romance', 'Science Fiction', 'Biographies and Autobiographies'
    )
    WHEN 'personal-development' THEN JSON_ARRAY(
      'Self-Help Books', 'Motivational Books', 'History', 'Philosophy',
      'Psychology', 'Business and Finance', 'Entrepreneurship',
      'Communication Skills', 'Personality Development'
    )
    ELSE JSON_ARRAY()
  END,
  '$[*]' COLUMNS (
    sort_order FOR ORDINALITY,
    name VARCHAR(150) PATH '$'
  )
) AS shelf_names;

INSERT IGNORE INTO categories (name) VALUES
  ('Mathematics'), ('English'), ('Hindi'), ('Environmental Studies (EVS)'),
  ('General Knowledge'), ('Drawing and Activity Books'), ('Social Science'),
  ('Computer Science'), ('Reference Books'), ('NCERT and Board Exam Books'),
  ('Science Stream (PCM)'), ('Science Stream (PCB)'), ('Commerce Stream'),
  ('Arts and Humanities Stream'), ('Physics'), ('Chemistry'), ('Biology'),
  ('Accountancy'), ('Economics'), ('Business Studies'), ('Political Science'),
  ('Geography'), ('UPSC'), ('SSC'), ('Railway'), ('Banking'), ('GATE'), ('JEE'),
  ('NEET'), ('CAT'), ('Government Job Exams'), ('Current Affairs'),
  ('Python'), ('Java'), ('C and C++'), ('JavaScript'), ('HTML and CSS'),
  ('React.js'), ('Node.js'), ('Database and SQL'),
  ('Data Structures and Algorithms'), ('Artificial Intelligence'),
  ('Machine Learning'), ('Deep Learning'), ('Cyber Security'),
  ('Web Development'), ('Computer Science and Engineering'),
  ('Artificial Intelligence and Machine Learning'), ('Mechanical Engineering'),
  ('Civil Engineering'), ('Electrical Engineering'),
  ('Electronics and Communication'), ('BBA and MBA'), ('BCA and MCA'),
  ('BA, BSc and BCom'), ('Psychology'), ('Business and Finance'),
  ('Entrepreneurship'), ('Communication Skills'), ('Personality Development'),
  ('Novels'), ('Hindi Literature'), ('English Literature'),
  ('Comics and Graphic Novels'), ('Mystery and Thriller'),
  ('Biographies and Autobiographies'), ('Motivational Books'),
  ('Self-Help Books');

ALTER TABLE ebooks MODIFY COLUMN author_id INT NULL;

DELIMITER //
DROP PROCEDURE IF EXISTS add_library_column_if_missing//
CREATE PROCEDURE add_library_column_if_missing(
  IN table_name_value VARCHAR(64),
  IN column_name_value VARCHAR(64),
  IN column_definition_value TEXT
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = table_name_value
      AND COLUMN_NAME = column_name_value
  ) THEN
    SET @library_ddl = CONCAT(
      'ALTER TABLE `', table_name_value, '` ADD COLUMN `',
      column_name_value, '` ', column_definition_value
    );
    PREPARE library_statement FROM @library_ddl;
    EXECUTE library_statement;
    DEALLOCATE PREPARE library_statement;
  END IF;
END//
DELIMITER ;

CALL add_library_column_if_missing('ebooks', 'author_name', 'VARCHAR(150) NULL');
CALL add_library_column_if_missing('ebooks', 'shelf_id', 'INT NULL');
CALL add_library_column_if_missing('ebooks', 'language', 'VARCHAR(60) NOT NULL DEFAULT ''English''');
CALL add_library_column_if_missing('ebooks', 'format', 'VARCHAR(40) NOT NULL DEFAULT ''PDF''');
CALL add_library_column_if_missing('ebooks', 'cover_path', 'VARCHAR(255) NULL');
CALL add_library_column_if_missing('ebooks', 'local_pdf_path', 'VARCHAR(255) NULL');
CALL add_library_column_if_missing('ebooks', 'education_level', 'VARCHAR(100) NULL');
CALL add_library_column_if_missing('ebooks', 'class_level', 'VARCHAR(50) NULL');
CALL add_library_column_if_missing('ebooks', 'course_name', 'VARCHAR(150) NULL');
CALL add_library_column_if_missing('ebooks', 'semester', 'TINYINT UNSIGNED NULL');
CALL add_library_column_if_missing('ebooks', 'is_free', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_library_column_if_missing('ebooks', 'is_rentable', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_library_column_if_missing('ebooks', 'available_copies', 'INT UNSIGNED NOT NULL DEFAULT 1');
CALL add_library_column_if_missing('ebooks', 'created_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP');
CALL add_library_column_if_missing('ebooks', 'updated_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP');
CALL add_library_column_if_missing('ebooks', 'source_key', 'VARCHAR(100) NULL');

DELIMITER //
DROP PROCEDURE IF EXISTS add_library_column_if_missing//
DELIMITER ;

SET @has_ebook_shelf_fk = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'ebooks'
    AND CONSTRAINT_NAME = 'fk_ebooks_shelf'
);
SET @ebook_shelf_fk_ddl = IF(
  @has_ebook_shelf_fk = 0,
  'ALTER TABLE ebooks ADD CONSTRAINT fk_ebooks_shelf FOREIGN KEY (shelf_id) REFERENCES shelves(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE ebook_shelf_fk_statement FROM @ebook_shelf_fk_ddl;
EXECUTE ebook_shelf_fk_statement;
DEALLOCATE PREPARE ebook_shelf_fk_statement;

CREATE TABLE IF NOT EXISTS ebook_access_links (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ebook_id INT NOT NULL,
  access_type ENUM('read', 'download', 'borrow', 'purchase', 'preview') NOT NULL,
  label VARCHAR(120) NOT NULL,
  url VARCHAR(1000) NOT NULL,
  is_external TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY one_book_link_label (ebook_id, label),
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_favorites (
  user_id INT NOT NULL,
  ebook_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, ebook_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_rentals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  ebook_id INT NOT NULL,
  status ENUM('active', 'returned', 'cancelled') NOT NULL DEFAULT 'active',
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_at DATETIME NOT NULL,
  returned_at DATETIME NULL,
  INDEX rentals_by_user_status (user_id, status, due_at),
  INDEX rentals_by_book_status (ebook_id, status, due_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reading_progress (
  user_id INT NOT NULL,
  ebook_id INT NOT NULL,
  current_page INT UNSIGNED NOT NULL DEFAULT 0,
  total_pages INT UNSIGNED NULL,
  progress_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, ebook_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ebook_activity (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  ebook_id INT NOT NULL,
  action ENUM('view', 'read', 'download', 'borrow', 'favorite') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX activity_by_book_action_date (ebook_id, action, created_at),
  INDEX activity_by_user_date (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

UPDATE ebooks SET is_free = 1 WHERE price = 0 AND is_free = 0;

INSERT INTO ebooks (
  title, summary, price, file_path, author_id, category_id, author_name,
  shelf_id, language, format, is_free, is_rentable, source_key
)
SELECT catalog.title, catalog.summary, 0,
  JSON_UNQUOTE(JSON_EXTRACT(catalog.access_links, '$[0].url')),
  NULL, catalog.category_id, catalog.author_name, shelves.id, 'English',
  'PDF / EPUB', 1, 0, CONCAT('catalog-', catalog.id)
FROM catalog_books AS catalog
JOIN categories ON categories.id = catalog.category_id
LEFT JOIN racks ON racks.code = CASE
  WHEN categories.name IN ('Philosophy', 'History', 'Self-Help', 'Religion') THEN 'personal-development'
  WHEN categories.name = 'Science' THEN 'secondary'
  WHEN categories.name = 'Education' THEN 'primary'
  ELSE 'literature'
END
LEFT JOIN shelves ON shelves.rack_id = racks.id
  AND shelves.name = CASE categories.name
    WHEN 'Story' THEN 'Short Stories'
    WHEN 'Biography' THEN 'Biographies and Autobiographies'
    WHEN 'Mystery' THEN 'Mystery and Thriller'
    WHEN 'Fantasy' THEN 'Novels'
    WHEN 'Adventure' THEN 'Novels'
    WHEN 'Horror' THEN 'Mystery and Thriller'
    WHEN 'Drama' THEN 'English Literature'
    WHEN 'Children''s Books' THEN 'Novels'
    WHEN 'Fiction' THEN 'Novels'
    WHEN 'Classics' THEN 'English Literature'
    WHEN 'Memoir' THEN 'Biographies and Autobiographies'
    WHEN 'Self-Help' THEN 'Self-Help Books'
    WHEN 'Religion' THEN 'Philosophy'
    WHEN 'Education' THEN 'General Knowledge'
    ELSE categories.name
  END
WHERE NOT EXISTS (
  SELECT 1 FROM ebooks
  WHERE ebooks.source_key = CONCAT('catalog-', catalog.id)
);

INSERT IGNORE INTO ebook_access_links (ebook_id, access_type, label, url, is_external)
SELECT ebooks.id,
  CASE JSON_TABLE_links.link_type
    WHEN 'buy' THEN 'purchase'
    WHEN 'borrow' THEN 'borrow'
    WHEN 'read' THEN 'read'
    ELSE 'preview'
  END,
  JSON_TABLE_links.label, JSON_TABLE_links.url, 1
FROM catalog_books AS catalog
JOIN ebooks ON ebooks.source_key = CONCAT('catalog-', catalog.id)
JOIN JSON_TABLE(
  catalog.access_links,
  '$[*]' COLUMNS (
    label VARCHAR(120) PATH '$.label',
    link_type VARCHAR(32) PATH '$.type',
    url VARCHAR(1000) PATH '$.url'
  )
) AS JSON_TABLE_links;
