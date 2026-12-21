ALTER TABLE task_assignments ADD COLUMN is_manual boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- One-time classification of the exact legacy manual marker; runtime uses only is_manual.
UPDATE task_assignments SET is_manual = true WHERE reason = 'Manuell eingeplant.';
--> statement-breakpoint
-- Undo snapshots predate the new field too. Preserve explicit provenance when present.
UPDATE planning_state
SET previous = jsonb_set(previous, '{assignments}', (
 SELECT coalesce(jsonb_agg(
   CASE WHEN item ? 'isManual' THEN item
   ELSE item || jsonb_build_object('isManual', coalesce(item->>'reason' = 'Manuell eingeplant.', false)) END
 ), '[]'::jsonb)
 FROM jsonb_array_elements(previous->'assignments') AS item
))
WHERE previous IS NOT NULL AND jsonb_typeof(previous->'assignments') = 'array';
