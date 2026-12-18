CREATE TABLE `site_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`ai_quiz_enabled` integer DEFAULT false NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by_user_id` text,
	FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
