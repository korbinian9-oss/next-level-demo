ALTER TABLE tasks ADD COLUMN note text NOT NULL DEFAULT '',
  ADD CONSTRAINT tasks_note_length CHECK (length(note) <= 500);
