USE kitabghar;

DELIMITER //
DROP PROCEDURE IF EXISTS add_community_column_if_missing//
CREATE PROCEDURE add_community_column_if_missing(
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
    SET @community_ddl = CONCAT(
      'ALTER TABLE `', table_name_value, '` ADD COLUMN `',
      column_name_value, '` ', column_definition_value
    );
    PREPARE community_statement FROM @community_ddl;
    EXECUTE community_statement;
    DEALLOCATE PREPARE community_statement;
  END IF;
END//
DELIMITER ;

CALL add_community_column_if_missing('reviews', 'is_visible', 'TINYINT(1) NOT NULL DEFAULT 1');
CALL add_community_column_if_missing('reviews', 'created_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP');

DELIMITER //
DROP PROCEDURE IF EXISTS add_community_column_if_missing//
DELIMITER ;

CREATE TABLE IF NOT EXISTS user_genre_preferences (
  user_id INT NOT NULL,
  genre VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, genre),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_discussions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ebook_id INT NOT NULL,
  user_id INT NOT NULL,
  title VARCHAR(160) NOT NULL,
  body VARCHAR(3000) NOT NULL,
  is_visible TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX discussions_by_book (ebook_id, is_visible, created_at),
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS community_comments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  target_type ENUM('review', 'discussion') NOT NULL,
  target_id BIGINT NOT NULL,
  user_id INT NOT NULL,
  body VARCHAR(1500) NOT NULL,
  is_visible TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX comments_by_target (target_type, target_id, is_visible, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS community_likes (
  user_id INT NOT NULL,
  target_type ENUM('review', 'discussion') NOT NULL,
  target_id BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, target_type, target_id),
  INDEX likes_by_target (target_type, target_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS community_reports (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  target_type ENUM('review', 'discussion', 'comment') NOT NULL,
  target_id BIGINT NOT NULL,
  ebook_id INT NOT NULL,
  reporter_id INT NOT NULL,
  reason VARCHAR(80) NOT NULL,
  details VARCHAR(1000) NOT NULL DEFAULT '',
  status ENUM('pending', 'resolved', 'dismissed') NOT NULL DEFAULT 'pending',
  admin_note VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  INDEX community_reports_by_status (status, created_at),
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reading_goals (
  user_id INT NOT NULL,
  period_code ENUM('daily', 'weekly', 'monthly') NOT NULL,
  target_books SMALLINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, period_code),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS completed_books (
  user_id INT NOT NULL,
  ebook_id INT NOT NULL,
  completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, ebook_id),
  INDEX completed_by_date (user_id, completed_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ebook_id) REFERENCES ebooks(id) ON DELETE CASCADE
);

INSERT IGNORE INTO completed_books (user_id, ebook_id, completed_at)
SELECT user_id, ebook_id, updated_at
FROM reading_progress
WHERE progress_percent >= 100;

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id INT NOT NULL,
  achievement_code VARCHAR(60) NOT NULL,
  unlocked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, achievement_code),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS author_profiles (
  author_id INT PRIMARY KEY,
  display_name VARCHAR(120) NULL,
  biography TEXT NOT NULL,
  website_url VARCHAR(255) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS author_follows (
  reader_id INT NOT NULL,
  author_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (reader_id, author_id),
  INDEX follows_by_author (author_id, created_at),
  FOREIGN KEY (reader_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);
