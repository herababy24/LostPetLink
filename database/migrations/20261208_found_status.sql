USE lostpet_link;

ALTER TABLE lost_pets
  MODIFY status ENUM('Missing', 'Reunited', 'Found', 'Closed') NOT NULL DEFAULT 'Missing';

ALTER TABLE found_pets
  MODIFY status ENUM('Looking for owner', 'Reunited', 'Found', 'Closed') NOT NULL DEFAULT 'Looking for owner';

UPDATE lost_pets SET status = 'Found' WHERE status = 'Reunited';
UPDATE found_pets SET status = 'Found' WHERE status = 'Reunited';

ALTER TABLE lost_pets
  MODIFY status ENUM('Missing', 'Found', 'Closed') NOT NULL DEFAULT 'Missing';

ALTER TABLE found_pets
  MODIFY status ENUM('Looking for owner', 'Found', 'Closed') NOT NULL DEFAULT 'Looking for owner';

UPDATE notifications
SET message = REPLACE(message, 'Reunited', 'Found')
WHERE type = 'report_update' AND message LIKE '%Reunited%';
