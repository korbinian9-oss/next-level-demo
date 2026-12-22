import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apportionedMinutes } from '../backend/domain/distribution.ts';
import { manualScheduleIssue } from '../backend/domain/manual-schedule.ts';
import { addMinutes, minutesBetween, scheduledEnd } from '../backend/domain/planner.ts';
import { projectIssue } from '../backend/domain/projects.ts';
import { previewWorkdaySchedule } from '../backend/domain/workday-schedule.ts';
import {
  distributionShares,
  maxTaskMinutes,
  moment,
  type Assignment,
  type Command,
  type Plan,
} from '../shared/planning.ts';
import { SchedulingCalendar } from './SchedulingCalendar.tsx';
import { InputField } from './InputField.tsx';
import { Icon } from './Icon.tsx';
import { comparePeople, personLabel } from './format.ts';
import { formatTaskDuration, placementDate, previewPlacement } from './placement.ts';
import {
  balanceShares,
  dayCapacity,
  dayStart,
  equalShares,
  firstFreeStart,
  type ShareInput,
} from './scheduling.ts';
import './scheduling-calendar.css';
import './scheduling.css';

type Schedule = Extract<Command, { type: 'schedule' }>;
export function MoveFields({
  plan,
  task,
  assignment,
  today,
  memberIds,
  onDirty,
  onPlanningBlocked,
}: {
  plan: Plan;
  task: Plan['tasks'][number];
  assignment: Assignment | undefined;
  today: string;
  memberIds?: string[];
  onDirty?: () => void;
  onPlanningBlocked: (blocked: boolean) => void;
}) {
  const feedbackId = useId();
  const peopleFields = useRef<HTMLFieldSetElement>(null);
  const dayControls = useRef<HTMLFieldSetElement>(null);
  const revealDay = useRef(false);
  const focusPerson = useRef<number | null>(null);
  const team = useMemo(
    () => plan.people.filter((p) => !memberIds || memberIds.includes(p.id)).toSorted(comparePeople),
    [plan.people, memberIds],
  );
  const existing = plan.assignments
    .filter((a) => a.taskId === task.id)
    .toSorted((a, b) => a.startAt.localeCompare(b.startAt));
  const [shares, setShares] = useState<ShareInput[]>(() => {
    const saved = new Map(
      existing.map((a) => [
        a.personId,
        { personId: a.personId, percent: String(a.sharePercent ?? 100) },
      ]),
    );
    return saved.size
      ? [...saved.values()].sort(
          (a, b) =>
            team.findIndex((p) => p.id === a.personId) - team.findIndex((p) => p.id === b.personId),
        )
      : team[0]
        ? [{ personId: team[0].id, percent: '100' }]
        : [];
  });
  useLayoutEffect(() => {
    if (focusPerson.current !== null) {
      peopleFields.current?.querySelectorAll('select')[focusPerson.current]?.focus();
      focusPerson.current = null;
    }
  }, [shares.length]);
  const [startDate, setStartDate] = useState(() => {
    if (assignment) return assignment.startAt.slice(0, 10);
    for (let day = 0; day < 28; day++) {
      const date = addMinutes(today + 'T00:00', day * 1440).slice(0, 10);
      if (team[0] && firstFreeStart(plan, task.id, team[0].id, date)) return date;
    }
    return today;
  });
  const lastEnd = existing
    .map((a) => a.endAt)
    .sort()
    .at(-1);
  const [endDate, setEndDate] = useState(lastEnd?.slice(0, 10) ?? startDate);
  const [multiDay, setMultiDay] = useState(
    existing.some((a) => a.endAt.slice(0, 10) > a.startAt.slice(0, 10)),
  );
  const [autoTime, setAutoTime] = useState(!assignment);
  const [time, setTime] = useState(assignment?.startAt.slice(11) ?? '09:00');
  const [endTime, setEndTime] = useState(
    lastEnd?.slice(11) ??
      scheduledEnd(startDate + 'T09:00', task.durationMinutes)?.slice(11) ??
      '17:00',
  );
  const [rangeEnd, setRangeEnd] = useState(false);
  useLayoutEffect(() => {
    if (revealDay.current && !rangeEnd) {
      dayControls.current?.scrollIntoView({ block: 'nearest' });
      revealDay.current = false;
    }
  });
  const [changed, setChanged] = useState(false);
  const [durationOverride, setDurationOverride] = useState<number>();
  const [balance, setBalance] = useState(true);
  const [dailyMinutes, setDailyMinutes] = useState<Record<string, number>>(() => {
    const values: Record<string, number> = {};
    for (const a of existing.filter((a) => a.startAt.slice(0, 10) === startDate))
      values[a.personId] = (values[a.personId] ?? 0) + minutesBetween(a.startAt, a.endAt);
    return values;
  });
  function dirty() {
    setChanged(true);
    onDirty?.();
  }
  const numeric = shares.map((s) => ({ personId: s.personId, percent: Number(s.percent) }));
  const validShares =
    distributionShares.safeParse(numeric).success &&
    numeric.every((s) => team.some((p) => p.id === s.personId));
  const starts = new Map(
    shares.map((s) => [
      s.personId,
      autoTime
        ? (firstFreeStart(plan, task.id, s.personId, startDate) ??
          dayStart(plan, s.personId, startDate))
        : startDate + 'T' + time,
    ]),
  );
  const anchor = [...numeric].sort(
    (a, b) => b.percent - a.percent || a.personId.localeCompare(b.personId),
  )[0];
  const anchorStart = anchor && starts.get(anchor.personId);
  const durationMinutes = durationOverride ?? task.durationMinutes;
  function resizeRange(first: string, last: string, clock: string) {
    if (!anchor || !validShares || !moment.safeParse(last + 'T' + clock).success) {
      setDurationOverride(0);
      return;
    }
    const begin = autoTime
      ? (firstFreeStart(plan, task.id, anchor.personId, first) ??
        dayStart(plan, anchor.personId, first))
      : first + 'T' + time;
    const span = minutesBetween(begin, last + 'T' + clock);
    let total = Math.round((span * 100) / anchor.percent);
    if (span > 0) {
      for (let attempt = 0; attempt < 100 && total > 0 && total <= maxTaskMinutes; attempt++) {
        const assigned = apportionedMinutes(total, numeric).find(
          (s) => s.personId === anchor.personId,
        )!.minutes;
        if (assigned === span) break;
        total += assigned < span ? 1 : -1;
      }
    }
    setDurationOverride(total);
  }
  const durationValid =
    Number.isInteger(durationMinutes) && durationMinutes > 0 && durationMinutes <= maxTaskMinutes;
  const entries = validShares && durationValid ? apportionedMinutes(durationMinutes, numeric) : [];
  const quotas = new Map(
    entries.map((s) => [
      s.personId,
      Math.min(
        s.minutes,
        dailyMinutes[s.personId] ??
          dayCapacity(plan, task.id, s.personId, startDate, starts.get(s.personId)),
      ),
    ]),
  );
  const dailyPreview =
    !multiDay && entries.length
      ? previewWorkdaySchedule(
          plan,
          task.id,
          entries.map((s) => ({
            personId: s.personId,
            minutes: s.minutes,
            sharePercent: s.percent,
            startAt: starts.get(s.personId)!,
            firstDayMinutes: quotas.get(s.personId)!,
            fixedStart: !autoTime,
          })),
        )
      : { slots: [], error: undefined };
  const placements =
    !changed && existing.length
      ? existing.map((a) => ({
          personId: a.personId,
          startAt: a.startAt,
          endAt: a.endAt,
          sharePercent: a.sharePercent ?? 100,
          isLocked: a.isLocked,
        }))
      : !multiDay
        ? dailyPreview.slots
        : validShares && durationValid
          ? apportionedMinutes(durationMinutes, numeric).map((s) => ({
              personId: s.personId,
              startAt: starts.get(s.personId)!,
              endAt: scheduledEnd(starts.get(s.personId)!, s.minutes) ?? '',
              sharePercent: s.percent,
            }))
          : [];
  const anchorEnd = placements.find((p) => p.personId === anchor?.personId)?.endAt;
  useLayoutEffect(() => {
    if (anchorEnd) setEndTime(anchorEnd.slice(11));
  }, [anchorEnd]);
  const command: Schedule = {
    type: 'schedule',
    taskId: task.id,
    durationMinutes,
    placements,
    isLocked: assignment?.isLocked ?? false,
  };
  let issue = !validShares
    ? 'Bitte Personen wählen und zusammen 100 % vergeben.'
    : !durationValid
      ? 'Bitte einen gültigen Zeitraum bis höchstens 365 Tage wählen.'
      : placements.some(
            (p) => !moment.safeParse(p.startAt).success || !moment.safeParse(p.endAt).success,
          )
        ? 'Bitte gültige Uhrzeiten wählen.'
        : ((changed || !existing.length ? dailyPreview.error : undefined) ??
          manualScheduleIssue(plan, command));
  if (!issue) issue = placements.map((p) => projectIssue(plan, task.id, p)).find(Boolean);
  if (
    !issue &&
    multiDay &&
    (changed || !existing.length) &&
    placements.some((p) => p.endAt > (multiDay ? endDate : startDate) + 'T23:59')
  )
    issue = 'Bitte im Kalender den tatsächlichen Endtag auswählen oder die Endzeit anpassen.';
  const capacityMissing =
    !multiDay &&
    numeric.filter(
      (s) =>
        (quotas.get(s.personId) ?? 0) >
        dayCapacity(plan, task.id, s.personId, startDate, starts.get(s.personId)),
    );
  const warnings = placements.flatMap((p) => {
    const person = plan.people.find((person) => person.id === p.personId);
    if (!person || !moment.safeParse(p.startAt).success || !moment.safeParse(p.endAt).success)
      return [];
    return (previewPlacement(plan, task, person, p.startAt, 'editor', p.endAt)?.warnings ?? []).map(
      (w) => personLabel(plan.people, p.personId) + ': ' + w,
    );
  });
  useLayoutEffect(() => onPlanningBlocked(!!issue), [issue, onPlanningBlocked]);
  const selectedDates: string[] = [];
  for (
    let date = startDate;
    date <= (multiDay ? endDate : startDate) && selectedDates.length <= 365;
    date = addMinutes(date + 'T00:00', 1440).slice(0, 10)
  ) {
    selectedDates.push(date);
    if (date === '9999-12-31') break;
  }
  function selectDay(date: string) {
    revealDay.current = true;
    dirty();
    setDailyMinutes({});
    if (!multiDay || !rangeEnd) {
      setStartDate(date);
      setEndDate(date);
      setRangeEnd(multiDay);
      setDurationOverride(undefined);
    } else {
      setStartDate(date < startDate ? date : startDate);
      setEndDate(date > startDate ? date : startDate);
      setRangeEnd(false);
      resizeRange(
        date < startDate ? date : startDate,
        date > startDate ? date : startDate,
        endTime,
      );
    }
  }
  function changePeople(next: ShareInput[]) {
    if (next.length !== shares.length) focusPerson.current = Math.max(0, next.length - 1);
    setShares(equalShares(next));
    dirty();
  }
  return (
    <div className="unified-schedule">
      <p>
        <strong>{task.title}</strong> · {formatTaskDuration(task.durationMinutes)}
      </p>
      {task.note && (
        <p className="task-note">
          <strong>Bemerkung:</strong> {task.note}
        </p>
      )}
      <fieldset className="schedule-people" ref={peopleFields}>
        <legend>
          <Icon name="list" /> Personen und Arbeitsanteile
        </legend>
        {shares.map((s, index) => (
          <div className="schedule-person" key={s.personId}>
            <label>
              Person {shares.length > 1 ? index + 1 : ''}
              <select
                aria-label={shares.length === 1 ? 'Person' : `Person ${index + 1}`}
                value={team.some((p) => p.id === s.personId) ? s.personId : ''}
                onChange={(e) => {
                  setShares(
                    shares.map((row, i) =>
                      i === index ? { ...row, personId: e.target.value } : row,
                    ),
                  );
                  dirty();
                }}
              >
                {!team.some((p) => p.id === s.personId) && (
                  <option value="">Person neu wählen</option>
                )}
                {team
                  .filter(
                    (p) => p.id === s.personId || !shares.some((row) => row.personId === p.id),
                  )
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {personLabel(plan.people, p.id)}
                    </option>
                  ))}
              </select>
            </label>
            <InputField
              label={`Anteil ${personLabel(plan.people, s.personId)} (%)`}
              type="number"
              min="1"
              max="100"
              required
              value={s.percent}
              onChange={(e) => {
                const next = shares.map((row, i) =>
                  i === index ? { ...row, percent: e.target.value } : row,
                );
                setShares(balance && shares.length > 1 ? balanceShares(next, index) : next);
                dirty();
              }}
            />
            {shares.length > 1 && (
              <button
                type="button"
                className="plain"
                aria-label={`${personLabel(plan.people, s.personId)} entfernen`}
                onClick={() => changePeople(shares.filter((_, i) => i !== index))}
              >
                ×
              </button>
            )}
          </div>
        ))}
        <div className="schedule-person-actions">
          <button
            type="button"
            disabled={!team.some((p) => !shares.some((s) => s.personId === p.id))}
            onClick={() => {
              const p = team.find((p) => !shares.some((s) => s.personId === p.id));
              if (p) changePeople([...shares, { personId: p.id, percent: '0' }]);
            }}
          >
            <Icon name="plus" /> Weitere Person
          </button>
          {shares.length > 1 && (
            <>
              <button type="button" onClick={() => changePeople(shares)}>
                Gleichmäßig verteilen
              </button>
              <label className="check">
                <input
                  type="checkbox"
                  checked={balance}
                  onChange={(e) => setBalance(e.target.checked)}
                />
                Anteile automatisch ausgleichen
              </label>
            </>
          )}
        </div>
        <span className={!validShares ? 'error' : ''}>
          Summe {numeric.reduce((sum, s) => sum + s.percent, 0)} %
        </span>
      </fieldset>
      <SchedulingCalendar
        options={
          <>
            <label className="check schedule-multi">
              <input
                type="checkbox"
                name="multiDay"
                checked={multiDay}
                onChange={(e) => {
                  setMultiDay(e.target.checked);
                  setDailyMinutes({});
                  setEndDate(startDate);
                  setRangeEnd(false);
                  setDurationOverride(undefined);
                  dirty();
                }}
              />
              <Icon name="calendar" /> Mehrtägig
            </label>
            <p id="schedule-day-help">
              {multiDay
                ? rangeEnd
                  ? 'Jetzt den Endtag wählen. Nächte und Tage dazwischen gehören zum Termin.'
                  : 'Anfangs- und Endtag wählen. Der Zeitraum bleibt durchgehend.'
                : 'Einen Tag auswählen.'}
            </p>
          </>
        }
        anchorDate={startDate}
        selectedDates={selectedDates}
        onSelect={selectDay}
        dayInfo={(date) => ({
          busy: numeric.some((s) => !firstFreeStart(plan, task.id, s.personId, date)),
          note: numeric.length
            ? `Noch ${formatTaskDuration(Math.min(...numeric.map((s) => dayCapacity(plan, task.id, s.personId, date))))} Tageskapazität frei`
            : '',
        })}
      >
        <fieldset className="schedule-day-controls" ref={dayControls}>
          <legend>
            {multiDay ? 'Uhrzeiten' : 'Pensum am ' + placementDate(startDate + 'T00:00')}
          </legend>
          {!multiDay &&
            entries.map((s) => {
              const id = feedbackId + '-' + s.personId;
              const quota = quotas.get(s.personId)!;
              const free = dayCapacity(
                plan,
                task.id,
                s.personId,
                startDate,
                starts.get(s.personId),
              );
              return (
                <div className="schedule-day-amount" key={s.personId}>
                  <label htmlFor={id}>
                    <span>
                      Tagespensum
                      {entries.length > 1 ? ' ' + personLabel(plan.people, s.personId) : ''}
                    </span>
                    <span className="schedule-day-value" aria-hidden="true">
                      {formatTaskDuration(quota)}
                    </span>
                  </label>
                  <input
                    id={id}
                    type="range"
                    min="0"
                    max={s.minutes}
                    step="1"
                    value={quota}
                    aria-valuetext={formatTaskDuration(quota) + ' am ausgewählten Tag'}
                    onChange={(e) => {
                      setDailyMinutes({ ...dailyMinutes, [s.personId]: Number(e.target.value) });
                      dirty();
                    }}
                  />
                  <small>
                    {formatTaskDuration(free)} frei · {formatTaskDuration(s.minutes - quota)} auf
                    folgenden Arbeitstagen
                  </small>
                </div>
              );
            })}
          <label className="check">
            <input
              type="checkbox"
              checked={autoTime}
              onChange={(e) => {
                setTime(anchorStart?.slice(11) ?? time);
                setAutoTime(e.target.checked);
                dirty();
              }}
            />
            Erste freie Uhrzeit je Person verwenden
          </label>
          <div className="form-columns">
            <InputField
              label="Startzeit"
              aria-describedby={feedbackId}
              type="time"
              required
              value={autoTime ? (anchorStart?.slice(11) ?? '09:00') : time}
              onChange={(e) => {
                setDailyMinutes(Object.fromEntries(quotas));
                setAutoTime(false);
                setTime(e.target.value);
                dirty();
              }}
            />
            {multiDay && (
              <InputField
                label="Endzeit"
                type="time"
                required
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  resizeRange(startDate, endDate, e.target.value);
                  dirty();
                }}
              />
            )}
          </div>
          <p role="status" id={feedbackId} className="schedule-end">
            {placements.length === 1 && placements[0]?.endAt
              ? placements[0].startAt.slice(0, 10) === placements[0].endAt.slice(0, 10)
                ? `Ende ${placements[0].endAt.slice(11)} Uhr`
                : `${placementDate(placements[0].startAt)}, ${placements[0].startAt.slice(11)} – ${placementDate(placements[0].endAt)}, ${placements[0].endAt.slice(11)} Uhr`
              : `${placements.length} Teiltermine in der Vorschau`}
          </p>
        </fieldset>
      </SchedulingCalendar>
      {multiDay && (
        <p className="placement">
          Das Ende gilt für den längsten Arbeitsanteil. Die Vorschau zeigt die Zeiten aller
          Personen, einschließlich Nächten.
        </p>
      )}
      {issue && (
        <p className="error" role="alert">
          {issue}
        </p>
      )}
      <section className="schedule-preview" aria-label="Planungsvorschau">
        <div>
          <h3>
            <Icon name="timeline" /> Planungsvorschau
          </h3>
          {durationValid && (
            <p>
              Gesamtaufwand: {formatTaskDuration(durationMinutes)}
              {durationMinutes !== task.durationMinutes && ' · wird beim Speichern geändert'}
            </p>
          )}
          <ul>
            {placements.map((p, index) => (
              <li key={index}>
                <strong>
                  {personLabel(plan.people, p.personId)} · {p.sharePercent} %
                </strong>
                <span>
                  {placementDate(p.startAt)}, {p.startAt.slice(11)} – {placementDate(p.endAt)},{' '}
                  {p.endAt.slice(11)} Uhr
                </span>
              </li>
            ))}
          </ul>
          {capacityMissing && capacityMissing.length > 0 && (
            <div className="placement warning" aria-live="polite">
              <Icon name="warning" />{' '}
              {capacityMissing
                .map((s) => {
                  return `${personLabel(plan.people, s.personId)}: ${formatTaskDuration((quotas.get(s.personId) ?? 0) - dayCapacity(plan, task.id, s.personId, startDate, starts.get(s.personId)))} zu wenig Tageskapazität`;
                })
                .join(' · ')}
              .{' '}
              <button
                type="button"
                onClick={() => {
                  setMultiDay(true);
                  setEndDate(startDate);
                  setDailyMinutes({});
                  setDurationOverride(undefined);
                  setRangeEnd(false);
                  dirty();
                }}
              >
                Mehrtägig verwenden
              </button>
            </div>
          )}
          {!!warnings.length && (
            <ul className="placement warning" aria-live="polite">
              {[...new Set(warnings)]
                .filter(
                  (warning) =>
                    !capacityMissing ||
                    !capacityMissing.length ||
                    !warning.includes('Tageskapazität überschritten'),
                )
                .map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
            </ul>
          )}
        </div>
      </section>
      {!issue && <input type="hidden" name="schedule" value={JSON.stringify(command)} />}
    </div>
  );
}
