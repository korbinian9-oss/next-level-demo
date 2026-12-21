ALTER TABLE tasks
  DROP CONSTRAINT tasks_duration_minutes_check,
  ADD CONSTRAINT tasks_duration_minutes_check CHECK (duration_minutes BETWEEN 1 AND 525600);
