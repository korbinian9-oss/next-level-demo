import { useId, useState } from 'react';
import {
  exceptionDateProblem,
  exceptionDates,
  exceptionRangeMessage,
  lastExceptionDate,
  localDate,
  weekday,
} from '../shared/availability.ts';
import { type Command, type Plan } from '../shared/planning.ts';
import { InputField } from './InputField.tsx';
import { personLabel } from './format.ts';

export const weekdays = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];
const shortDays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const standardHours = { startTime: '08:00', endTime: '17:00' };
const windowMessage = 'Das Ende muss nach dem Beginn liegen.';

type Window = typeof standardHours;
type DraftDay = Window & { enabled: boolean };
type ExceptionDraft = Partial<Window> & { absent?: boolean };

function invalidWindow({ startTime, endTime }: Window) {
  return !startTime || !endTime || endTime <= startTime;
}

export function useAvailabilityDraft(
  plan: Plan,
  personId: string,
  initial: { date?: string; weekday?: number } | undefined,
  today: string,
) {
  const rules = plan.rules.filter((rule) => rule.personId === personId);
  const [mode, setMode] = useState(initial?.weekday ? 'rule' : 'exception');
  const [day, selectDay] = useState(initial?.weekday ?? weekday(today));
  const [week, setWeek] = useState(() =>
    weekdays.map((_, index): DraftDay => {
      const rule = rules.find((item) => item.weekday === index + 1);
      const hours = rule ?? standardHours;
      return {
        startTime: hours.startTime,
        endTime: hours.endTime,
        enabled: Boolean(rule || (!rules.length && initial?.weekday === index + 1)),
      };
    }),
  );
  const [date, setDate] = useState(initial?.date ?? today);
  const [interval, setInterval] = useState<0 | 1 | 2>(0);
  const [until, setUntil] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ExceptionDraft>>({});
  const existing =
    interval === 0
      ? plan.exceptions.find((item) => item.personId === personId && item.date === date)
      : undefined;
  const draftKey = existing?.date ?? 'new';
  const draft = drafts[draftKey];
  const regular = date && rules.find((rule) => rule.weekday === weekday(date));
  const defaults = regular || standardHours;
  const absent = draft?.absent ?? existing?.startTime === null;
  const hours = {
    startTime: draft?.startTime ?? existing?.startTime ?? defaults.startTime,
    endTime: draft?.endTime ?? existing?.endTime ?? defaults.endTime,
  };
  const workingDay = week[day - 1]!;
  const days = week.flatMap(({ enabled, startTime, endTime }, index) =>
    enabled ? [{ weekday: index + 1, startTime, endTime }] : [],
  );
  const badDay = days.find(invalidWindow)?.weekday;
  const exception: Extract<Command, { type: 'saveException' }> = {
    type: 'saveException',
    personId,
    date,
    startTime: absent ? null : hours.startTime,
    endTime: absent ? null : hours.endTime,
    ...(interval ? { repeat: { intervalWeeks: interval, until } } : {}),
    ...(existing ? { replaceExisting: true } : {}),
  };
  const dates = exceptionDates(date, exception.repeat);
  const dateProblem = dates
    ? exceptionDateProblem(plan, exception, dates)
    : interval && date && until
      ? exceptionRangeMessage
      : '';
  const command: Command | undefined =
    mode === 'rule'
      ? badDay
        ? undefined
        : { type: 'saveWorkweek', personId, days }
      : dates && !dateProblem && (absent || !invalidWindow(hours))
        ? exception
        : undefined;

  return {
    mode,
    setMode,
    day,
    selectDay,
    week,
    workingDay,
    badDay,
    date,
    setDate,
    interval,
    setInterval,
    until,
    setUntil,
    hours,
    absent,
    existing,
    dates,
    dateProblem,
    command,
    hasRegularHours: rules.length > 0,
    changeDay(update: Partial<DraftDay>) {
      setWeek((previous) =>
        previous.map((entry, index) => (index + 1 === day ? { ...entry, ...update } : entry)),
      );
    },
    applyWeekPreset() {
      setWeek((previous) =>
        previous.map((entry, index) => (index < 5 ? { ...standardHours, enabled: true } : entry)),
      );
    },
    changeException(update: ExceptionDraft) {
      setDrafts((previous) => ({ ...previous, [draftKey]: { ...previous[draftKey], ...update } }));
    },
  };
}

function TimeWindow({
  value,
  disabled,
  onChange,
}: {
  value: Window;
  disabled: boolean;
  onChange: (update: Partial<Window>) => void;
}) {
  const id = useId();
  const invalid = !disabled && value.startTime && value.endTime && value.endTime <= value.startTime;
  return (
    <>
      <div className="form-columns">
        <InputField
          label="Beginn"
          type="time"
          disabled={disabled}
          required
          value={value.startTime}
          onChange={(event) => onChange({ startTime: event.target.value })}
        />
        <InputField
          label="Ende"
          type="time"
          disabled={disabled}
          required
          value={value.endTime}
          problem={invalid ? windowMessage : ''}
          aria-describedby={invalid ? id : undefined}
          onChange={(event) => onChange({ endTime: event.target.value })}
        />
      </div>
      {invalid && (
        <p className="error" id={id} role="alert">
          {windowMessage}
        </p>
      )}
    </>
  );
}

export function AvailabilityFields({
  draft,
  plan,
  personId,
  onDirty,
  clear,
}: {
  draft: ReturnType<typeof useAvailabilityDraft>;
  plan: Plan;
  personId: string;
  onDirty: () => void;
  clear: (date: string) => void;
}) {
  const problemId = useId();
  return (
    <>
      <p>
        <strong>{personLabel(plan.people, personId)}</strong>
      </p>
      <label>
        Art der Verfügbarkeit
        <select value={draft.mode} onChange={(event) => draft.setMode(event.target.value)}>
          <option value="exception">Datumsbezogene Ausnahme</option>
          <option value="rule">Reguläre Arbeitszeit</option>
        </select>
      </label>
      {draft.mode === 'rule' ? (
        <>
          <div className="workweek-days" role="group" aria-label="Wochentag">
            {draft.week.map((entry, index) => (
              <button
                type="button"
                key={index}
                aria-label={weekdays[index]}
                aria-pressed={draft.day === index + 1}
                onClick={() => draft.selectDay(index + 1)}
              >
                <strong>{shortDays[index]}</strong>
                <span>
                  {entry.enabled && !invalidWindow(entry)
                    ? `${entry.startTime}–${entry.endTime}`
                    : entry.enabled
                      ? 'Prüfen'
                      : 'Frei'}
                </span>
              </button>
            ))}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.workingDay.enabled}
              onChange={(event) => draft.changeDay({ enabled: event.target.checked })}
            />
            {weekdays[draft.day - 1]} ist Arbeitstag
          </label>
          {draft.workingDay.enabled && (
            <TimeWindow value={draft.workingDay} disabled={false} onChange={draft.changeDay} />
          )}
          <div className="workweek-presets" role="group" aria-label="Arbeitszeitvorlagen">
            {!draft.hasRegularHours && (
              <button
                type="button"
                onClick={() => {
                  draft.applyWeekPreset();
                  onDirty();
                }}
              >
                Mo–Fr 08:00–17:00
              </button>
            )}
            {[
              ['Ganzer Tag', '08:00', '17:00'],
              ['Vormittag', '08:00', '12:00'],
              ['Nachmittag', '13:00', '17:00'],
            ].map(([label, startTime, endTime]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  draft.changeDay({ enabled: true, startTime, endTime });
                  onDirty();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {draft.badDay && draft.badDay !== draft.day && (
            <p className="error" role="alert">
              Bitte die Arbeitszeiten für {weekdays[draft.badDay - 1]} prüfen.
            </p>
          )}
        </>
      ) : (
        <>
          <InputField
            label="Ausnahmedatum"
            type="date"
            required
            min="0001-01-01"
            max="9999-12-31"
            value={draft.date}
            onChange={(event) => draft.setDate(event.target.value)}
            aria-describedby={draft.dateProblem ? problemId : undefined}
          />
          <label>
            Wiederholung
            <select
              value={draft.interval}
              onChange={(event) => draft.setInterval(Number(event.target.value) as 0 | 1 | 2)}
            >
              <option value={0}>Einmalig</option>
              <option value={1}>Wöchentlich</option>
              <option value={2}>Alle 14 Tage</option>
            </select>
          </label>
          {draft.interval > 0 && (
            <InputField
              label="Wiederholen bis einschließlich"
              type="date"
              required
              min={draft.date || '0001-01-01'}
              max={lastExceptionDate(draft.date) ?? '9999-12-31'}
              value={draft.until}
              onChange={(event) => draft.setUntil(event.target.value)}
              aria-describedby={draft.dateProblem ? problemId : undefined}
            />
          )}
          {draft.dateProblem && (
            <p className="error" id={problemId} role="alert">
              {draft.dateProblem}
            </p>
          )}
          {draft.interval > 0 && draft.dates && !draft.dateProblem && (
            <p>{draft.dates.length} Termine. Jeder Termin kann später einzeln bearbeitet werden.</p>
          )}
          {draft.existing && (
            <p>Du bearbeitest die vorhandene Ausnahme am {localDate(draft.date)}.</p>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={draft.absent}
              onChange={(event) => draft.changeException({ absent: event.target.checked })}
            />
            Ganztägig abwesend
          </label>
          <TimeWindow
            value={draft.hours}
            disabled={draft.absent}
            onChange={draft.changeException}
          />
          {draft.existing && (
            <button type="button" onClick={() => clear(draft.date)}>
              Ausnahme entfernen
            </button>
          )}
        </>
      )}
    </>
  );
}
