CREATE TABLE `fleet_archive` (
	`vessel_id` text PRIMARY KEY NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
