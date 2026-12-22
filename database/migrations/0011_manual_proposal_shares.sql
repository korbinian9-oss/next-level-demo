-- Manual edits in the unified dialog may distribute a draft across several people.
ALTER TABLE task_assignments
  DROP CONSTRAINT task_assignments_share_check,
  ADD CONSTRAINT task_assignments_share_check CHECK (
    share_percent IS NULL OR (
      share_percent BETWEEN 1 AND 100 AND alternative_person_id IS NULL
    )
  );
