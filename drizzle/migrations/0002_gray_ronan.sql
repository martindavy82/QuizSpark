ALTER TABLE `quiz_session` ADD `play_mode` text DEFAULT 'classic' NOT NULL;--> statement-breakpoint
ALTER TABLE `quiz_session` ADD `join_code` text;--> statement-breakpoint
ALTER TABLE `quiz_session` ADD `party_config_json` text;--> statement-breakpoint
CREATE INDEX `quiz_session_join_code_status_idx` ON `quiz_session` (`join_code`,`status`);