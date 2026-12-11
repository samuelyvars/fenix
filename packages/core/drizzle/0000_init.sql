CREATE TABLE `raw_payload` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`endpoint` text NOT NULL,
	`item_key` text NOT NULL,
	`status` integer NOT NULL,
	`body` text,
	`fetched_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `raw_payload_endpoint_item` ON `raw_payload` (`endpoint`,`item_key`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_state` (
	`dataset` text PRIMARY KEY NOT NULL,
	`synced_through` text,
	`backfilled_from` text,
	`last_run_at` text,
	`status` text DEFAULT 'idle' NOT NULL,
	`error` text
);
