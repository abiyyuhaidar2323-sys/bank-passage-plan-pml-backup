CREATE TABLE `voyage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`vessel_id` text NOT NULL,
	`voyage_id` text NOT NULL,
	`payload` text NOT NULL,
	`action` text NOT NULL,
	`revision` integer NOT NULL,
	`saved_at` text NOT NULL,
	`saved_by` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `voyages` (
	`vessel_id` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL
);
