CREATE TABLE `heart_rate_day` (
	`date` text PRIMARY KEY NOT NULL,
	`min_hr` integer,
	`max_hr` integer,
	`samples` text NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
