CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `bank_question` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`text` text NOT NULL,
	`normalized_text` text NOT NULL,
	`choices_json` text NOT NULL,
	`correct_choice_index` integer NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`explanation` text DEFAULT '' NOT NULL,
	`saved_at` text NOT NULL,
	`edited_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bank_question_owner_idx` ON `bank_question` (`owner_id`);--> statement-breakpoint
CREATE INDEX `bank_question_owner_norm_idx` ON `bank_question` (`owner_id`,`normalized_text`);--> statement-breakpoint
CREATE TABLE `quiz` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text DEFAULT 'Untitled Quiz' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`starter` text DEFAULT 'random' NOT NULL,
	`scoring_mode` text DEFAULT 'mystery' NOT NULL,
	`fixed_points` integer DEFAULT 1 NOT NULL,
	`wrong_mode` text DEFAULT 'keep' NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`share_slug` text,
	`cloned_from_id` text,
	`play_count` integer DEFAULT 0 NOT NULL,
	`clone_count` integer DEFAULT 0 NOT NULL,
	`published_at` text,
	`created_at` text NOT NULL,
	`edited_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quiz_share_slug_unique` ON `quiz` (`share_slug`);--> statement-breakpoint
CREATE INDEX `quiz_owner_idx` ON `quiz` (`owner_id`);--> statement-breakpoint
CREATE INDEX `quiz_visibility_edited_idx` ON `quiz` (`visibility`,`edited_at`);--> statement-breakpoint
CREATE TABLE `quiz_question` (
	`id` text PRIMARY KEY NOT NULL,
	`quiz_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`choices_json` text DEFAULT '["","","",""]' NOT NULL,
	`correct_choice_index` integer,
	`explanation` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`quiz_id`) REFERENCES `quiz`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `quiz_question_quiz_pos_idx` ON `quiz_question` (`quiz_id`,`position`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`role` text DEFAULT 'user' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`sound_enabled` integer DEFAULT true NOT NULL,
	`sound_volume` integer DEFAULT 65 NOT NULL,
	`show_welcome` integer DEFAULT true NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer,
	`updated_at` integer
);
