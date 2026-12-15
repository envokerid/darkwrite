-- Threads keep their own agent, settings and folder. Existing threads take
-- their group's agent and settings, and keep working in the group's folder.
CREATE TABLE `__new_chat_thread` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`title` text NOT NULL,
	`agentProfileId` text NOT NULL,
	`agentConfig` text,
	`folderId` text NOT NULL,
	`archivedAt` integer,
	`createdAt` integer NOT NULL,
	`modifiedAt` integer NOT NULL,
	FOREIGN KEY (`groupId`) REFERENCES `chat_group`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_chat_thread`("id", "groupId", "title", "agentProfileId", "agentConfig", "folderId", "archivedAt", "createdAt", "modifiedAt")
SELECT t."id", t."groupId", t."title", g."agentProfileId", g."agentConfig", t."groupId", t."archivedAt", t."createdAt", t."modifiedAt"
FROM `chat_thread` t JOIN `chat_group` g ON g."id" = t."groupId";
--> statement-breakpoint
DROP TABLE `chat_thread`;
--> statement-breakpoint
ALTER TABLE `__new_chat_thread` RENAME TO `chat_thread`;
--> statement-breakpoint
-- The built-in General group, listed under the sidebar's Chats header.
INSERT INTO `chat_group`("id", "title", "orderHint", "agentProfileId", "systemPrompt", "agentConfig", "archivedAt", "createdAt", "modifiedAt")
SELECT 'general', 'General', 'a0',
	coalesce((SELECT "agentProfileId" FROM `chat_group` ORDER BY "createdAt" LIMIT 1), 'opencode'),
	NULL, NULL, NULL, CAST(strftime('%s', 'now') AS integer), CAST(strftime('%s', 'now') AS integer)
WHERE NOT EXISTS (SELECT 1 FROM `chat_group` WHERE "id" = 'general');
