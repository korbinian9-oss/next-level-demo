ALTER TABLE task_assignments
  ADD COLUMN alternative_slots jsonb,
  DROP CONSTRAINT task_assignments_share_check,
  ADD CONSTRAINT task_assignments_share_check CHECK (
    share_percent IS NULL OR (
      share_percent BETWEEN 1 AND 100 AND (state = 'confirmed' OR share_percent = 100)
      AND alternative_person_id IS NULL
    )
  ),
  ADD CONSTRAINT task_assignments_alternative_slots_check CHECK (
    alternative_slots IS NULL OR (state = 'proposed' AND jsonb_typeof(alternative_slots) = 'array' AND jsonb_array_length(alternative_slots) > 0)
  );
