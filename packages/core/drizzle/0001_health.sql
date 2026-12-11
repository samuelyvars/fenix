CREATE TABLE `body_battery` (
	`date` text PRIMARY KEY NOT NULL,
	`samples` text NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `daily_summary` (
	`date` text PRIMARY KEY NOT NULL,
	`steps` integer,
	`step_goal` integer,
	`distance_m` real,
	`floors_up` integer,
	`floors_down` integer,
	`calories_total` integer,
	`calories_active` integer,
	`calories_resting` integer,
	`hr_min` integer,
	`hr_max` integer,
	`hr_resting` integer,
	`intensity_moderate_min` integer,
	`intensity_vigorous_min` integer,
	`stress_avg` integer,
	`stress_max` integer,
	`stress_rest_min` integer,
	`stress_low_min` integer,
	`stress_medium_min` integer,
	`stress_high_min` integer,
	`stress_activity_min` integer,
	`stress_unmeasured_min` integer,
	`body_battery_min` integer,
	`body_battery_max` integer,
	`body_battery_charged` integer,
	`body_battery_drained` integer,
	`body_battery_latest` integer,
	`respiration_avg` real,
	`respiration_min` real,
	`respiration_max` real,
	`spo2_avg` real,
	`spo2_min` real,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `hrv` (
	`date` text PRIMARY KEY NOT NULL,
	`last_night_avg` integer,
	`last_night_5min_high` integer,
	`weekly_avg` integer,
	`baseline_low_upper` integer,
	`baseline_balanced_low` integer,
	`baseline_balanced_upper` integer,
	`status` text,
	`feedback` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sleep` (
	`date` text PRIMARY KEY NOT NULL,
	`start_at` text,
	`end_at` text,
	`start_local` text,
	`end_local` text,
	`sleep_s` integer NOT NULL,
	`deep_s` integer,
	`light_s` integer,
	`rem_s` integer,
	`awake_s` integer,
	`nap_s` integer,
	`unmeasurable_s` integer,
	`awake_count` integer,
	`respiration_avg` real,
	`respiration_min` real,
	`respiration_max` real,
	`stress_avg` real,
	`score` integer,
	`score_qualifier` text,
	`need_min` integer,
	`need_baseline_min` integer,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `vo2max` (
	`date` text NOT NULL,
	`sport` text NOT NULL,
	`value` real NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`date`, `sport`)
);
