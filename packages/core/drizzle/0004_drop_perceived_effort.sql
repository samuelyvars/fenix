ALTER TABLE `activity` DROP COLUMN `rpe`;--> statement-breakpoint
ALTER TABLE `activity` DROP COLUMN `feel`;--> statement-breakpoint
ALTER TABLE `activity` DROP COLUMN `detail_fetched_at`;--> statement-breakpoint
DELETE FROM `raw_payload` WHERE `endpoint` = '/activity-service/activity';