CREATE TABLE `section_permissions` (
	`group_name` text NOT NULL,
	`section` text NOT NULL,
	`level` text DEFAULT 'none' NOT NULL,
	PRIMARY KEY(`group_name`, `section`),
	FOREIGN KEY (`group_name`) REFERENCES `groups`(`name`) ON UPDATE no action ON DELETE cascade
);
