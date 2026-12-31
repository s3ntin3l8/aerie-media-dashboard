CREATE TABLE `removed_requests` (
	`request_id` integer PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`tmdb_id` integer NOT NULL,
	`title` text NOT NULL,
	`year` integer,
	`seasons` text,
	`user_id` integer,
	`user_name` text,
	`asked_at` integer,
	`removed_at` integer NOT NULL
);
