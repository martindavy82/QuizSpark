CREATE TABLE `ai_generation_quota` (
	`day` text PRIMARY KEY NOT NULL,
	`request_count` integer DEFAULT 0 NOT NULL
);
