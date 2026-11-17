CREATE TABLE `pandu_job_parts` (
	`id` text NOT NULL,
	`offset` integer NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`id`, `offset`),
	FOREIGN KEY (`id`) REFERENCES `pandu_jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `pandu_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`provider` text NOT NULL,
	`payload` text NOT NULL,
	`created` integer NOT NULL,
	`available` integer NOT NULL,
	`total` integer NOT NULL,
	`done` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`state` text,
	`reason` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`lease` text,
	`lease_until` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pandu_jobs_ready` ON `pandu_jobs` (`status`,`available`,`lease_until`);