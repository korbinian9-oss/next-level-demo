import { ProjectFields } from './Projects.tsx';
import { hourInput, parseHours } from '../shared/hours.ts';
import { useState } from 'react';
import { maxTaskMinutes, type Assignment, type Plan } from '../shared/planning.ts';
import { priorityLabel, personLabel } from './format.ts';
import { InputField } from './InputField.tsx';
import { formatTaskDuration, previewPlacement } from './placement.ts';
import { TimePreview } from './TimePreview.tsx';

export function TaskFields({
  plan,
  task,
  assignment,
}: {
  plan: Plan;
  task?: Plan['tasks'][number];
  assignment?: Assignment;
}) {
  const [durationMinutes, setDuration] = useState(task?.durationMinutes ?? 60);
  const [dueAt, setDueAt] = useState(task?.dueAt ?? null);
  const person = assignment && plan.people.find((item) => item.id === assignment.personId);
  const valid =
    Number.isInteger(durationMinutes) && durationMinutes > 0 && durationMinutes <= maxTaskMinutes;
  const preview =
    task && assignment && person && valid
      ? previewPlacement(
          plan,
          { ...task, durationMinutes, dueAt },
          person,
          assignment.startAt,
          'editor',
          task.durationMinutes === durationMinutes ? assignment.endAt : undefined,
        )
      : undefined;
  const error =
    task && assignment && person && valid && !preview && task.durationMinutes !== durationMinutes
      ? 'Das Ende liegt außerhalb des Kalenders. Bitte die Dauer verkürzen oder den Termin umplanen.'
      : '';
  const description =
    assignment && assignment.sharePercent === undefined ? 'placement-preview' : undefined;
  return (
    <>
      <InputField
        label="Aufgabentitel"
        name="title"
        required
        maxLength={180}
        defaultValue={task?.title}
      />
      <div className="form-columns">
        <div className="duration-field">
          <InputField
            label="Aufwand (Std:Min)"
            name="effort"
            readOnly={
              assignment?.sharePercent !== undefined &&
              (assignment.state === 'confirmed' || assignment.isLocked)
            }
            type="text"
            maxLength={7}
            required
            defaultValue={hourInput(task?.durationMinutes ?? 60)}
            onChange={(event) => setDuration(parseHours(event.target.value))}
            problem={valid ? error : 'Ungültiger Aufwand'}
            aria-describedby={valid ? description : 'effort-error'}
          />
          <input type="hidden" name="duration" value={valid ? durationMinutes : ''} />
          {!valid && (
            <span className="error" id="effort-error" role="alert">
              Bitte eine Zeit von 0:01 bis 8760:00 eingeben, zum Beispiel 1:30.
            </span>
          )}
          {valid && durationMinutes >= 1440 && <small>{formatTaskDuration(durationMinutes)}</small>}
        </div>
        <label>
          Priorität
          <select name="priority" defaultValue={task?.priority ?? 'medium'}>
            {Object.entries(priorityLabel).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </div>
      {assignment?.sharePercent !== undefined &&
        (assignment.state === 'confirmed' || assignment.isLocked) && (
          <small>Zum Ändern des Aufwands zuerst die Verteilung aufheben.</small>
        )}
      {assignment && assignment.sharePercent === undefined && person && (
        <TimePreview
          preview={preview}
          error={error}
          startAt={assignment.startAt}
          person={personLabel(plan.people, person.id)}
        />
      )}
      <InputField
        label="Fällig am (optional)"
        name="dueAt"
        type="datetime-local"
        min="0001-01-01T00:00"
        max="9999-12-31T23:59"
        defaultValue={task?.dueAt ?? ''}
        onChange={(event) => setDueAt(event.target.value || null)}
        aria-describedby={description}
      />
      <ProjectFields plan={plan} task={task} />
      <label>
        Zusatzbemerkung (optional)
        <textarea
          name="note"
          rows={2}
          maxLength={500}
          defaultValue={task?.note}
          placeholder="Zum Beispiel: Freigabe vor Versand einholen"
        />
      </label>
    </>
  );
}
