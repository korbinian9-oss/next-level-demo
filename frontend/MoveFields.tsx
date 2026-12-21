import { useMemo, useState } from 'react';
import { DistributionFields } from './DistributionFields.tsx';
import { TimePreview } from './TimePreview.tsx';
import { InputField } from './InputField.tsx';
import { maxTaskMinutes, moment, type Assignment, type Plan } from '../shared/planning.ts';
import { minutesBetween, scheduledEnd } from '../backend/domain/planner.ts';
import { comparePeople, personLabel } from './format.ts';
import { formatTaskDuration, previewPlacement } from './placement.ts';
import './distribution.css';
import { projectIssue } from '../backend/domain/projects.ts';

export function MoveFields({
  plan,
  task,
  assignment,
  today,
  memberIds,
  onDirty,
  onDistributionBlocked,
}: {
  plan: Plan;
  task: Plan['tasks'][number];
  assignment: Assignment | undefined;
  today: string;
  memberIds?: string[];
  onDirty?: () => void;
  onDistributionBlocked: (blocked: boolean) => void;
}) {
  const team = useMemo(() => {
    const members = memberIds && new Set(memberIds);
    return plan.people.filter((person) => !members || members.has(person.id)).sort(comparePeople);
  }, [plan.people, memberIds]);
  const distribution = plan.assignments.filter(
    (item) => item.taskId === task.id && item.sharePercent !== undefined,
  );
  const [distribute, setDistribute] = useState(distribution.length > 0);
  const [isLocked, setLocked] = useState(
    assignment?.isLocked ?? distribution[0]?.isLocked ?? false,
  );

  function chooseMode(next: boolean) {
    if (next === distribute) return;
    setDistribute(next);
    onDirty?.();
  }

  return (
    <>
      <div className="placement-mode" role="group" aria-label="Planungsart">
        <button type="button" aria-pressed={!distribute} onClick={() => chooseMode(false)}>
          Fester Termin
        </button>
        <button type="button" aria-pressed={distribute} onClick={() => chooseMode(true)}>
          Auf Arbeitstage verteilen
        </button>
      </div>
      {task.note && <div className="task-note">{task.note}</div>}
      <FixedAppointmentFields
        active={!distribute}
        plan={plan}
        task={task}
        team={team}
        assignment={assignment}
        today={today}
        replacesDistribution={distribution.length > 0}
        isLocked={isLocked}
        setLocked={setLocked}
      />
      <DistributionFields
        active={distribute}
        plan={plan}
        task={task}
        team={team}
        distribution={distribution}
        assignment={assignment}
        today={today}
        isLocked={isLocked}
        setLocked={setLocked}
        onDirty={onDirty}
        onDistributionBlocked={onDistributionBlocked}
      />
    </>
  );
}

function FixedAppointmentFields({
  active,
  plan,
  task,
  team,
  assignment,
  today,
  replacesDistribution,
  isLocked,
  setLocked,
}: {
  active: boolean;
  plan: Plan;
  task: Plan['tasks'][number];
  team: Plan['people'];
  assignment: Assignment | undefined;
  today: string;
  replacesDistribution: boolean;
  isLocked: boolean;
  setLocked: (value: boolean) => void;
}) {
  const [personId, setPersonId] = useState(assignment?.personId ?? team[0]?.id);
  const [date, setDate] = useState(assignment?.startAt.slice(0, 10) ?? today);
  const [time, setTime] = useState(assignment?.startAt.slice(11) ?? '09:00');
  const [end, setEnd] = useState<{ date: string; time: string } | null>(null);
  const person = team.find((item) => item.id === personId);
  const startAt = date + 'T' + time;
  const validStart = moment.safeParse(startAt).success;
  const calculatedEnd = validStart ? scheduledEnd(startAt, task.durationMinutes) : null;
  const endAt = end && `${end.date}T${end.time}`;
  const duration =
    endAt && validStart && moment.safeParse(endAt).success
      ? minutesBetween(startAt, endAt)
      : undefined;
  const endError =
    duration === undefined
      ? ''
      : duration <= 0
        ? 'Das Ende muss nach dem Beginn liegen.'
        : duration > maxTaskMinutes
          ? 'Der Zeitraum darf höchstens 365 Tage dauern.'
          : '';
  const startError =
    validStart && !end && !calculatedEnd
      ? 'Das Ende liegt außerhalb des Kalenders. Bitte den Beginn oder die Dauer ändern.'
      : '';
  const previewEnd = end ? (duration !== undefined && !endError ? endAt : null) : calculatedEnd;
  const preview =
    active && person && previewEnd
      ? previewPlacement(plan, task, person, startAt, 'editor', previewEnd)
      : undefined;

  const issue =
    active && person && previewEnd
      ? projectIssue(plan, task.id, { personId: person.id, startAt, endAt: previewEnd })
      : undefined;
  return (
    <fieldset className="fixed-appointment" hidden={!active} disabled={!active}>
      <p>
        <strong>{task.title}</strong>
        {!end && ' · ' + formatTaskDuration(task.durationMinutes)}
      </p>
      {replacesDistribution && (
        <p className="placement warning">
          Beim Speichern ersetzt dieser feste Termin alle bisherigen Teiltermine der Verteilung.
        </p>
      )}
      <label>
        Person
        <select
          name="person"
          aria-label="Person"
          required
          value={person?.id ?? ''}
          onChange={(event) => setPersonId(event.target.value)}
        >
          {!person && (
            <option value="" disabled>
              Person neu wählen
            </option>
          )}
          {team.map((item) => (
            <option key={item.id} value={item.id}>
              {personLabel(plan.people, item.id)}
            </option>
          ))}
        </select>
      </label>
      <div className="form-columns">
        <InputField
          label="Datum"
          name="date"
          type="date"
          min="0001-01-01"
          max="9999-12-31"
          required
          defaultValue={assignment?.startAt.slice(0, 10) ?? today}
          aria-describedby="placement-preview"
          onChange={(event) => setDate(event.target.value)}
        />
        <InputField
          label="Startzeit"
          problem={startError || issue}
          name="time"
          type="time"
          required
          defaultValue={assignment?.startAt.slice(11) ?? '09:00'}
          onChange={(event) => setTime(event.target.value)}
          aria-describedby="placement-preview"
        />
      </div>
      <TimePreview
        preview={preview}
        error={startError || endError || issue || ''}
        startAt={startAt}
        duration={end ? duration : undefined}
      />
      <div className="move-options">
        {active && (
          <label className="check">
            <input
              type="checkbox"
              name="locked"
              checked={isLocked}
              onChange={(event) => setLocked(event.target.checked)}
            />
            Zuweisung fixieren
          </label>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={end !== null}
            onChange={(event) =>
              setEnd(
                event.target.checked
                  ? {
                      date: calculatedEnd?.slice(0, 10) ?? date,
                      time: calculatedEnd?.slice(11) ?? '',
                    }
                  : null,
              )
            }
          />
          Ende festlegen
        </label>
      </div>
      {end && (
        <div className="form-columns">
          <InputField
            label="Enddatum"
            name="endDate"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            required
            defaultValue={end.date}
            aria-describedby="placement-preview"
            onChange={(event) => setEnd({ ...end, date: event.target.value })}
          />
          <InputField
            label="Endzeit"
            name="endTime"
            type="time"
            required
            defaultValue={end.time}
            problem={endError}
            aria-describedby="placement-preview"
            onChange={(event) => setEnd({ ...end, time: event.target.value })}
          />
        </div>
      )}
      {replacesDistribution && <input type="hidden" name="replaceDistribution" value="true" />}
    </fieldset>
  );
}
