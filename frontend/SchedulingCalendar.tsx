import { useId, useRef, useState, type ReactNode } from 'react';
import { addMinutes, berlinNow } from '../backend/domain/planner.ts';
import { date as dateSchema } from '../shared/planning.ts';
import { weekday } from '../shared/availability.ts';
import { Icon } from './Icon.tsx';
import './scheduling-calendar.css';

export interface DayInfo {
  disabled?: boolean;
  note?: string;
  busy?: boolean;
}
const months = new Intl.DateTimeFormat('de-DE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const fullDate = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
function shift(date: string, days: number) {
  const next = addMinutes(date + 'T00:00', days * 1440).slice(0, 10);
  return dateSchema.safeParse(next).success ? next : undefined;
}
const monday = (date: string) => shift(date, 1 - weekday(date)) ?? '0001-01-01';
export function SchedulingCalendar({
  anchorDate,
  selectedDates,
  onSelect,
  dayInfo,
  options,
  children,
}: {
  anchorDate: string;
  selectedDates: string[];
  onSelect: (date: string) => void;
  dayInfo?: (date: string) => DayInfo;
  options?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [weeks, setWeeks] = useState(2);
  const [start, setStart] = useState(() => monday(selectedDates.toSorted()[0] ?? anchorDate));
  const days = Array.from({ length: weeks * 7 }, (_, i) => shift(start, i));
  const selected = new Set(selectedDates);
  const today = berlinNow(new Date()).slice(0, 10);
  const prev = shift(start, -7);
  const next = shift(start, 7);
  const labels = [
    ...new Set(
      days
        .filter((date): date is string => !!date)
        .map((date) => months.format(new Date(date + 'T12:00Z'))),
    ),
  ];
  const outside = selectedDates.filter((date) => !days.includes(date)).length;
  return (
    <div ref={root} className="scheduling-calendar" role="group" aria-label="Planungstage">
      <div className="scheduling-calendar__header">
        <button
          type="button"
          aria-label="Vorherige Kalenderwoche"
          disabled={!prev}
          onClick={() => prev && setStart(prev)}
        >
          <Icon name="prev" />
        </button>
        <strong id={id} aria-live="polite">
          {labels.join(' – ')}
        </strong>
        <button
          type="button"
          aria-label="Nächste Kalenderwoche"
          disabled={!next}
          onClick={() => next && setStart(next)}
        >
          <Icon name="next" />
        </button>
      </div>
      <div className="scheduling-calendar__period" role="group" aria-label="Kalenderumfang">
        {[2, 4].map((n) => (
          <button key={n} type="button" aria-pressed={weeks === n} onClick={() => setWeeks(n)}>
            {n} Wochen
          </button>
        ))}
      </div>
      {options}
      <div className="scheduling-calendar__grid" aria-labelledby={id}>
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => (
          <span className="scheduling-calendar__weekday" key={day} aria-hidden="true">
            {day}
          </span>
        ))}
        {days.map((date, index) => {
          if (!date) return <span key={index} />;
          const info = dayInfo?.(date);
          return (
            <button
              key={date}
              type="button"
              data-date={date}
              data-today={date === today || undefined}
              data-busy={info?.busy || undefined}
              aria-current={date === today ? 'date' : undefined}
              aria-pressed={selected.has(date)}
              aria-label={fullDate.format(new Date(date + 'T12:00Z'))}
              title={info?.note}
              disabled={info?.disabled}
              onClick={() => onSelect(date)}
              onKeyDown={(event) => {
                const offset = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[
                  event.key
                ];
                if (offset === undefined) return;
                event.preventDefault();
                const target = shift(date, offset);
                if (target)
                  root.current
                    ?.querySelector<HTMLButtonElement>(`button[data-date="${target}"]`)
                    ?.focus();
              }}
            >
              <span>{Number(date.slice(8))}</span>
              {selected.has(date) && (
                <span className="calendar-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      {children}
      {outside > 0 && (
        <small role="status">{outside} ausgewählte Tage außerhalb dieses Ausschnitts</small>
      )}
    </div>
  );
}
