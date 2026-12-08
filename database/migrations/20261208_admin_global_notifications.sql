USE lostpet_link;

ALTER TABLE users
  ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER password_hash;

ALTER TABLE found_pets
  ADD COLUMN pet_name VARCHAR(100) NULL AFTER user_id;

ALTER TABLE notifications
  MODIFY COLUMN type ENUM(
    'possible_match',
    'report_update',
    'nearby_report',
    'new_report',
    'announcement'
  ) NOT NULL;
