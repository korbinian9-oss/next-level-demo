ALTER TABLE task_assignments
  ADD COLUMN share_percent integer,
  DROP CONSTRAINT assignment_task_key,
  ADD CONSTRAINT assignment_slot_key UNIQUE (customer_id, task_id, person_id, start_at, end_at),
  ADD CONSTRAINT task_assignments_share_check CHECK (
    share_percent IS NULL OR (
      share_percent BETWEEN 1 AND 100 AND state = 'confirmed' AND alternative_person_id IS NULL
    )
  );
--> statement-breakpoint
CREATE UNIQUE INDEX assignment_fixed_task_key
  ON task_assignments (customer_id, task_id) WHERE share_percent IS NULL;
