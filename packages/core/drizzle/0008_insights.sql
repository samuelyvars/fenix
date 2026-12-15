CREATE TABLE `insight` (
	`date` text NOT NULL,
	`place` text NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	`basis` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`date`, `place`)
);
