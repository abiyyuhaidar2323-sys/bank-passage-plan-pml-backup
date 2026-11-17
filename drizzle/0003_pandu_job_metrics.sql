ALTER TABLE `pandu_jobs` ADD `route_key` text;--> statement-breakpoint
ALTER TABLE `pandu_jobs` ADD `started_at` integer;--> statement-breakpoint
ALTER TABLE `pandu_jobs` ADD `weather_ms` integer DEFAULT 0 NOT NULL;