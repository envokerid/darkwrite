CREATE TABLE `chat_group` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`orderHint` text NOT NULL,
	`agentProfileId` text NOT NULL,
	`systemPrompt` text,
	`createdAt` integer NOT NULL,
	`modifiedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `chat_message` (
	`id` text PRIMARY KEY NOT NULL,
	`threadId` text NOT NULL,
	`seq` integer NOT NULL,
	`message` text NOT NULL,
	FOREIGN KEY (`threadId`) REFERENCES `chat_thread`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `chat_thread` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`title` text NOT NULL,
	`createdAt` integer NOT NULL,
	`modifiedAt` integer NOT NULL,
	FOREIGN KEY (`groupId`) REFERENCES `chat_group`(`id`) ON UPDATE no action ON DELETE cascade
);
