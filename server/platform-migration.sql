USE kitabghar;

DELIMITER //
DROP PROCEDURE IF EXISTS add_platform_column_if_missing//
CREATE PROCEDURE add_platform_column_if_missing(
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
    SET @platform_ddl = CONCAT(
      'ALTER TABLE `', table_name_value, '` ADD COLUMN `',
      column_name_value, '` ', column_definition_value
    );
    PREPARE platform_statement FROM @platform_ddl;
    EXECUTE platform_statement;
    DEALLOCATE PREPARE platform_statement;
  END IF;
END//
DELIMITER ;

CALL add_platform_column_if_missing('ebooks', 'subtitle', 'VARCHAR(255) NULL');
CALL add_platform_column_if_missing('ebooks', 'genre', 'VARCHAR(100) NULL');
CALL add_platform_column_if_missing('ebooks', 'is_written_book', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_platform_column_if_missing('ebooks', 'publication_status', 'ENUM(''draft'', ''pending'', ''approved'', ''rejected'') NOT NULL DEFAULT ''approved''');
CALL add_platform_column_if_missing('ebooks', 'visibility', 'ENUM(''private'', ''public'') NOT NULL DEFAULT ''public''');
CALL add_platform_column_if_missing('ebooks', 'is_premium', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_platform_column_if_missing('ebooks', 'cover_source', 'ENUM(''none'', ''manual'', ''extracted'') NOT NULL DEFAULT ''none''');
CALL add_platform_column_if_missing('ebooks', 'cover_extraction_status', 'ENUM(''not_started'', ''processed'', ''needs_selection'', ''failed'', ''skipped'') NOT NULL DEFAULT ''not_started''');
CALL add_platform_column_if_missing('ebooks', 'cover_page', 'INT UNSIGNED NULL');
CALL add_platform_column_if_missing('ebooks', 'cover_page_count', 'INT UNSIGNED NULL');
CALL add_platform_column_if_missing('users', 'created_at', 'DATETIME NULL');
CALL add_platform_column_if_missing('reading_progress', 'chapter_id', 'INT NULL');
CALL add_platform_column_if_missing('reading_progress', 'position_percent', 'DECIMAL(7,4) NOT NULL DEFAULT 0');

DELIMITER //
DROP PROCEDURE IF EXISTS add_platform_column_if_missing//
DELIMITER ;

CREATE TABLE IF NOT EXISTS book_chapters (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ebook_id INT NOT NULL,
  chapter_number INT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  content_html MEDIUMTEXT NOT NULL,
  word_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY one_chapter_number_per_book (ebook_id, chapter_number),
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS saved_books (
  user_id INT NOT NULL,
  ebook_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, ebook_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  plan_code ENUM('free', 'monthly', 'annual') PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  price DECIMAL(10,2) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  duration_days SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT IGNORE INTO subscription_plans (plan_code, name, price, currency, duration_days, enabled) VALUES
  ('free', 'Free Plan', 0, 'INR', 0, 1),
  ('monthly', 'Premium Monthly', NULL, 'INR', 30, 1),
  ('annual', 'Premium Annual', NULL, 'INR', 365, 1);

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT IGNORE INTO platform_settings (setting_key, setting_value) VALUES
  ('trial_enabled', '1'),
  ('trial_days', '30'),
  ('trial_eligibility_days', '30'),
  ('free_writing_book_limit', '5'),
  ('free_writing_chapter_limit', '20');

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  plan_code ENUM('monthly', 'annual') NOT NULL,
  status ENUM('active', 'cancelled', 'expired') NOT NULL DEFAULT 'active',
  started_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  cancelled_at DATETIME NULL,
  payment_transaction_id BIGINT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX subscriptions_by_user_status (user_id, status, ends_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS trial_records (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  email_snapshot VARCHAR(150) NOT NULL UNIQUE,
  status ENUM('active', 'expired', 'cancelled') NOT NULL DEFAULT 'active',
  started_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  duration_days SMALLINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  plan_code ENUM('monthly', 'annual') NOT NULL,
  provider VARCHAR(30) NOT NULL DEFAULT 'razorpay',
  provider_order_id VARCHAR(100) NOT NULL UNIQUE,
  provider_payment_id VARCHAR(100) NULL UNIQUE,
  amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status ENUM('pending', 'captured', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at DATETIME NULL,
  INDEX payments_by_user_created (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS in_app_notifications (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  notification_type VARCHAR(40) NOT NULL,
  dedupe_key VARCHAR(120) NOT NULL,
  message VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  UNIQUE KEY one_notification_per_event (user_id, dedupe_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_reports (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ebook_id INT NOT NULL,
  user_id INT NOT NULL,
  reason VARCHAR(80) NOT NULL,
  details VARCHAR(1000) NOT NULL DEFAULT '',
  status ENUM('pending', 'reviewed', 'dismissed') NOT NULL DEFAULT 'pending',
  admin_note VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  INDEX reports_by_status_created (status, created_at),
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

SET @has_progress_chapter_fk = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'reading_progress'
    AND CONSTRAINT_NAME = 'fk_progress_chapter'
);
SET @progress_chapter_fk_ddl = IF(
  @has_progress_chapter_fk = 0,
  'ALTER TABLE reading_progress ADD CONSTRAINT fk_progress_chapter FOREIGN KEY (chapter_id) REFERENCES book_chapters(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE progress_chapter_fk_statement FROM @progress_chapter_fk_ddl;
EXECUTE progress_chapter_fk_statement;
DEALLOCATE PREPARE progress_chapter_fk_statement;
