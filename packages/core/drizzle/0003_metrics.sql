CREATE TABLE `activity_metrics` (
	`activity_id` integer PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`gap_speed` real,
	`best_efforts` text,
	`decoupling_pct` real,
	`climb_vam` real,
	`climb_s` real,
	`descent_speed` real,
	`descent_s` real,
	`z2_speed` real,
	`z2_s` real,
	`z2_zone` text,
	`computed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE cascade
);
