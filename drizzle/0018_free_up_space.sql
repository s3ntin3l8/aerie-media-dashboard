CREATE TABLE `disk_history` (
	`disk` text NOT NULL,
	`day` text NOT NULL,
	`used_bytes` integer NOT NULL,
	`total_bytes` integer NOT NULL,
	PRIMARY KEY(`disk`, `day`)
);
--> statement-breakpoint
CREATE TABLE `kept_titles` (
	`kind` text NOT NULL,
	`external_id` integer NOT NULL,
	`title` text NOT NULL,
	`user_id` text NOT NULL,
	`kept_at` integer NOT NULL,
	`until` integer NOT NULL,
	PRIMARY KEY(`kind`, `external_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `kept_titles_user_idx` ON `kept_titles` (`user_id`);--> statement-breakpoint
CREATE TABLE `leaving_titles` (
	`kind` text NOT NULL,
	`external_id` integer NOT NULL,
	`title` text NOT NULL,
	`marked_by` text NOT NULL,
	`marked_at` integer NOT NULL,
	`until` integer NOT NULL,
	PRIMARY KEY(`kind`, `external_id`)
);
--> statement-breakpoint
CREATE TABLE `replacements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text DEFAULT 'release' NOT NULL,
	`restore_of` integer,
	`kind` text NOT NULL,
	`external_id` integer NOT NULL,
	`title` text NOT NULL,
	`season` integer,
	`episodes` text,
	`service_id` text NOT NULL,
	`record_id` integer NOT NULL,
	`old_files` text NOT NULL,
	`release_title` text NOT NULL,
	`release_size` integer NOT NULL,
	`release_score` integer,
	`new_files` text,
	`history_after` integer,
	`download_id` text,
	`import_sent_at` integer,
	`import_command_id` integer,
	`state` text NOT NULL,
	`reason` text,
	`recycle_bin` integer,
	`monitored_before` text NOT NULL,
	`keep` integer DEFAULT true NOT NULL,
	`by_user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `replacements_title_idx` ON `replacements` (`kind`,`external_id`);--> statement-breakpoint
CREATE INDEX `replacements_state_idx` ON `replacements` (`state`);