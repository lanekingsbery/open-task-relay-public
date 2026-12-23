CREATE INDEX `event_entity_time` ON `events` (`entity_type`,`entity_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `relay_finishing_candidate` ON `relay_finishing` (`candidate_id`) WHERE status='complete';--> statement-breakpoint
CREATE INDEX `result_task_time` ON `results` (`task_id`,`created_at`,`id`);