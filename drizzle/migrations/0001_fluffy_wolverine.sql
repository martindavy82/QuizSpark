CREATE TABLE `quiz_session` (
	`id` text PRIMARY KEY NOT NULL,
	`quiz_id` text NOT NULL,
	`host_user_id` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`blue_team_name` text DEFAULT 'Blue Team' NOT NULL,
	`red_team_name` text DEFAULT 'Red Team' NOT NULL,
	`blue_score` integer DEFAULT 0 NOT NULL,
	`red_score` integer DEFAULT 0 NOT NULL,
	`active_team` text DEFAULT 'blue' NOT NULL,
	`starter` text DEFAULT 'random' NOT NULL,
	`scoring_mode` text DEFAULT 'mystery' NOT NULL,
	`wrong_mode` text DEFAULT 'keep' NOT NULL,
	`question_index` integer DEFAULT 0 NOT NULL,
	`total_questions` integer DEFAULT 0 NOT NULL,
	`state_json` text NOT NULL,
	`started_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`quiz_id`) REFERENCES `quiz`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`host_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `quiz_session_host_status_idx` ON `quiz_session` (`host_user_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `quiz_session_host_quiz_status_idx` ON `quiz_session` (`host_user_id`,`quiz_id`,`status`);