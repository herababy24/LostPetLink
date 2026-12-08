CREATE DATABASE IF NOT EXISTS lostpet_link
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
USE lostpet_link;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS lost_pets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  pet_name VARCHAR(100) NOT NULL,
  pet_type ENUM('Dog', 'Cat', 'Other') NOT NULL,
  breed VARCHAR(100) NULL,
  gender ENUM('Male', 'Female', 'Unknown') NOT NULL DEFAULT 'Unknown',
  age VARCHAR(40) NULL,
  color VARCHAR(100) NOT NULL,
  distinguishing_features TEXT NULL,
  last_seen_location VARCHAR(255) NOT NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  date_last_seen DATE NOT NULL,
  description TEXT NULL,
  photo_path VARCHAR(255) NULL,
  status ENUM('Missing', 'Found', 'Closed') NOT NULL DEFAULT 'Missing',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_lost_status_type (status, pet_type),
  KEY idx_lost_date (date_last_seen),
  KEY idx_lost_location (last_seen_location),
  CONSTRAINT fk_lost_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS found_pets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  pet_name VARCHAR(100) NULL,
  pet_type ENUM('Dog', 'Cat', 'Other') NOT NULL,
  breed VARCHAR(100) NULL,
  gender ENUM('Male', 'Female', 'Unknown') NOT NULL DEFAULT 'Unknown',
  color VARCHAR(100) NOT NULL,
  physical_description TEXT NULL,
  location_found VARCHAR(255) NOT NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  date_found DATE NOT NULL,
  photo_path VARCHAR(255) NULL,
  additional_notes TEXT NULL,
  status ENUM('Looking for owner', 'Found', 'Closed') NOT NULL DEFAULT 'Looking for owner',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_found_status_type (status, pet_type),
  KEY idx_found_date (date_found),
  KEY idx_found_location (location_found),
  CONSTRAINT fk_found_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pet_matches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lost_pet_id BIGINT UNSIGNED NOT NULL,
  found_pet_id BIGINT UNSIGNED NOT NULL,
  confidence TINYINT UNSIGNED NOT NULL,
  reasons JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_pair (lost_pet_id, found_pet_id),
  CONSTRAINT fk_match_lost FOREIGN KEY (lost_pet_id) REFERENCES lost_pets(id) ON DELETE CASCADE,
  CONSTRAINT fk_match_found FOREIGN KEY (found_pet_id) REFERENCES found_pets(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('possible_match', 'report_update', 'nearby_report', 'new_report', 'announcement') NOT NULL,
  message VARCHAR(500) NOT NULL,
  related_lost_pet_id BIGINT UNSIGNED NULL,
  related_found_pet_id BIGINT UNSIGNED NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user_created (user_id, created_at),
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_lost FOREIGN KEY (related_lost_pet_id) REFERENCES lost_pets(id) ON DELETE SET NULL,
  CONSTRAINT fk_notification_found FOREIGN KEY (related_found_pet_id) REFERENCES found_pets(id) ON DELETE SET NULL
) ENGINE=InnoDB;
