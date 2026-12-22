import { Priority } from './Priority.tsx';
import { useLayoutEffect, type MouseEventHandler, type RefObject, type CSSProperties } from 'react';
import { assignmentKey, type Assignment, type Command, type Plan } from '../shared/planning.ts';
import { addMinutes, availableWindow } from '../backend/domain/planner.ts';
import { DropConfirmation } from './DropConfirmation.tsx';
import type { Editor } from './Editors.tsx';
import { backlogTasks, matchesSearch } from './filters.ts';
import { PagePicker, pageForPosition } from './PagePicker.tsx';
import {
  comparePeople,
  dateLabel,
  personLabel,
  priorityLabel,
  statusLabel,
  weekdayFormat,
} from './format.ts';
import { FirstMember, hasTeamMembers, TeamMember } from './Team.tsx';
import {
  clockMinutes,
  dayPercent,
  layoutDay,
  layoutWeek,
  minutesPerDay,
} from './timelineLayout.ts';
import { formatTaskDuration } from './placement.ts';
import { TimelineScroll } from './TimelineScroll.tsx';
import { useTimelineDrag } from './useTimelineDrag.ts';
import './timeline.css';

type TimelineProps = {
  grid: RefObject<HTMLDivElement | null>;
  plan: Plan;
  filter: string;
  onFilter: (filter: string) => void;
  dates: string[];
  today: string;
  openDay: (date: string) => void;
  showUnassigned: MouseEventHandler<HTMLButtonElement>;
  showTask: (id: string) => void;
  backlogPosition: number;
  onBacklogPage: (offset: number, taskId: string) => void;
  conflicts: Record<string, string[]>;
  manager: boolean;
  actorId?: string;
  pending: boolean;
  submit: (command: Command) => Promise<boolean>;
  edit: (editor: Editor) => void;
};

type Task = Plan['tasks'][number];
type DaySlot = ReturnType<typeof layoutDay>[number];
type WeekSlot = ReturnType<typeof layoutWeek>[number];

function slotStyle(
  slot: DaySlot | WeekSlot,
): CSSProperties & Record<`--timeline-${string}`, string> {
  const week = 'first' in slot;
  const left = week ? slot.first * minutesPerDay : slot.cardStart;
  const right = week ? slot.after * minutesPerDay : slot.cardEnd;
  const width = right - left;
  return {
    ...(week
      ? { gridColumn: `${slot.first + 1} / ${slot.after + 1}` }
      : { marginInlineStart: dayPercent(left), width: dayPercent(width) }),
    gridRow: slot.row + (week ? 2 : 1),
    '--timeline-bar-offset': `${((slot.start - left) / width) * 100}%`,
    '--timeline-bar-width': `${((slot.end - slot.start) / width) * 100}%`,
  };
}

function timeLabel(value: string) {
  return `${value.slice(8, 10)}.${value.slice(5, 7)}. ${value.slice(11)}`;
}

const shortDateFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const fullDateFormat = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'full',
  timeZone: 'UTC',
});
const hours = Array.from({ length: 13 }, (_, index) => index * 2);
const tones = ['green', 'teal', 'blue', 'purple'];
const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const iconPaths = {
  search: 'M15.5 15.5 21 21M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  warning: 'M10.3 4.2a2 2 0 0 1 3.4 0l8 13.8a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v4m0 4h.01',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5Zm7 5v2',
};

function TimelineIcon({ name }: { name: keyof typeof iconPaths }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

function AssignmentCard({
  task,
  assignment,
  name,
  date,
  conflicts,
  editable,
  pending,
  activate,
  slot,
}: {
  task: Task;
  assignment: Assignment;
  name: string;
  date: string;
  conflicts: string[];
  editable: boolean;
  pending: boolean;
  activate: () => void;
  slot: DaySlot | WeekSlot;
}) {
  const conflicted = conflicts.length > 0;
  const startTime = assignment.startAt.slice(0, 10) < date ? '00:00' : assignment.startAt.slice(11);
  const endTime = assignment.endAt.slice(0, 10) > date ? '24:00' : assignment.endAt.slice(11);
  const week = 'first' in slot;
  const multiDay = assignment.startAt.slice(0, 10) !== assignment.endAt.slice(0, 10);
  const fullRange = timeLabel(assignment.startAt) + ' – ' + timeLabel(assignment.endAt);
  const timeRange = week && multiDay ? fullRange : `${startTime}–${endTime}`;
  const long = week && slot.end - slot.start >= minutesPerDay;
  const progress =
    task.status === 'in_progress' || task.status === 'done' ? statusLabel[task.status] : null;
  const state = [
    progress,
    assignment.isLocked && 'Fixiert',
    assignment.state === 'proposed' && 'Vorschlag',
  ].filter(Boolean);
  const title = [
    task.title,
    task.note,
    'Priorität ' + priorityLabel[task.priority],
    multiDay ? fullRange : timeRange,
    ...state,
    ...conflicts,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      className="team-timeline__slot"
      style={slotStyle(slot)}
      data-day-index={week ? slot.first : undefined}
      data-last-day={week ? slot.after - 1 : undefined}
      data-long={long || undefined}
      data-before={(week && slot.continuesBefore) || undefined}
      data-after={(week && slot.continuesAfter) || undefined}
      data-state={assignment.state}
      data-conflict={conflicted}
    >
      <button
        className="team-timeline__assignment"
        data-task={task.id}
        data-slot={assignmentKey(assignment)}
        data-record={'appointment-' + task.id}
        type="button"
        draggable={editable && !pending}
        onClick={activate}
        aria-label={[
          task.title,
          timeRange,
          priorityLabel[task.priority],
          conflicted ? 'Konflikt' : assignment.state === 'proposed' ? 'Vorschlag' : null,
          progress,
          name,
          multiDay
            ? [assignment.startAt, assignment.endAt]
                .map(
                  (value) =>
                    fullDateFormat.format(new Date(value.slice(0, 10) + 'T12:00Z')) +
                    ' ' +
                    value.slice(11),
                )
                .join(' bis ')
            : fullDateFormat.format(new Date(date + 'T12:00Z')),
          assignment.isLocked && 'Fixiert',
          !progress && (assignment.state === 'confirmed' || conflicted) && 'Offen',
          assignment.sharePercent && assignment.sharePercent + ' %',
          !editable && 'Aufgabe anzeigen',
        ]
          .filter(Boolean)
          .join(', ')}
        aria-description={[
          'Priorität ' + priorityLabel[task.priority],
          ...conflicts,
          task.note && 'Bemerkung: ' + task.note,
        ]
          .filter(Boolean)
          .join('. ')}
        title={title}
      >
        {week && <span className="team-timeline__bar" aria-hidden="true" />}
        <span className="team-timeline__label">
          <span className="team-timeline__task-title">{task.title}</span>
          {task.note && (
            <small className="calendar-note" title={'Bemerkung: ' + task.note}>
              Bemerkung: {task.note}
            </small>
          )}
          <span className="team-timeline__task-time">
            {week && multiDay ? (
              <>
                <span>{timeLabel(assignment.startAt)} – </span>
                <span>{timeLabel(assignment.endAt)}</span>
              </>
            ) : (
              timeRange
            )}{' '}
            {assignment.sharePercent && <small>{assignment.sharePercent} %</small>}
            {assignment.isLocked && <TimelineIcon name="lock" />}
          </span>
          <span className="team-timeline__flags">
            <Priority value={task.priority} />
            {conflicted && (
              <span className="team-timeline__warning">
                <TimelineIcon name="warning" />
                Konflikt
              </span>
            )}
            {progress && (
              <span className={`task-badge task-status-${task.status}`}>{progress}</span>
            )}
            {!conflicted && assignment.state === 'proposed' && (
              <span className="team-timeline__task-time">Vorschlag</span>
            )}
          </span>
        </span>
      </button>
    </div>
  );
}

function positionWeek(region: HTMLElement, previousWidth?: number) {
  const corner = region.querySelector<HTMLElement>('.team-timeline__corner');
  if (!corner) return;
  const space = region.clientWidth - corner.offsetWidth;
  if (space <= 0) return;
  // Avoid partial days on narrow screens, including after a browser centers a tab stop.
  const visible = Math.min(7, Math.max(1, Math.floor(space / 100)));
  const width = space / visible;
  const first = Math.round(region.scrollLeft / (previousWidth || width));
  const cell = region.querySelector<HTMLElement>('[data-day-index]:focus-within');
  const from = Number(cell?.dataset.dayIndex ?? first);
  const through = Number(cell?.dataset.lastDay ?? from);
  // A continuation is a valid focus target too. Preserve its visible date when
  // a native dialog returns focus to the full bar, even on its last day.
  const start = Math.max(from - visible + 1, Math.min(first, through));
  region.style.setProperty('--timeline-week-day-width', width + 'px');
  region.scrollLeft = start * width;
  return width;
}

export function Timeline({
  grid,
  plan,
  filter,
  onFilter,
  dates,
  today,
  openDay,
  showUnassigned,
  showTask,
  backlogPosition,
  onBacklogPage,
  conflicts,
  manager,
  actorId,
  pending,
  submit,
  edit,
}: TimelineProps) {
  const query = filter.trim();
  const dayView = dates.length === 1;
  const tasks = new Map(plan.tasks.map((task) => [task.id, task]));
  const canAssign = manager && hasTeamMembers(plan);
  const backlog = backlogTasks(plan);
  const range = pageForPosition(backlog.length, backlogPosition, 8);
  const paged = range.total > range.size;
  const people = plan.people
    .toSorted(comparePeople)
    .map((person) => ({
      person,
      name: personLabel(plan.people, person.id),
      // Adding a new row or filtering the team should not recolor existing appointments.
      tone: tones[parseInt(person.id.slice(-2), 16) % tones.length],
    }))
    .filter(({ name }) => matchesSearch(name, query));
  const days = dates.map((date) => {
    const calendarDate = new Date(`${date}T12:00Z`);
    return {
      date,
      calendarDate,
      start: `${date}T00:00`,
      end: addMinutes(`${date}T00:00`, minutesPerDay),
      weekend: calendarDate.getUTCDay() % 6 === 0,
    };
  });

  const day = dayView ? dates[0] : undefined;
  useLayoutEffect(() => {
    const region = grid.current;
    if (!region) return;
    // Keep sticky content within the scrollport, excluding any vertical scrollbar.
    // Inline size containment can hide this grid after resizing a flex fieldset.
    let width = 0;
    let dayWidth: number | undefined;
    let automaticOffset = 0;
    const corner = region.querySelector<HTMLElement>('.team-timeline__corner')!;
    const measure = () => {
      // Text spacing and wrapped actions can change the sticky header's height.
      const height = corner.offsetHeight + 'px';
      if (region.style.getPropertyValue('--timeline-header-height') !== height)
        region.style.setProperty('--timeline-header-height', height);
      if (!region.clientWidth || width === region.clientWidth) return;
      const initial = !width;
      width = region.clientWidth;
      region.style.setProperty('--timeline-viewport', width + 'px');
      if (!day) {
        region
          .querySelector<HTMLElement>('.team-timeline__assignment:focus')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        dayWidth = positionWeek(region, dayWidth);
        return;
      }
      const lane = region.querySelector<HTMLElement>('.team-timeline__lane');
      if (!lane) return;
      const focused = region.querySelector<HTMLElement>('.team-timeline__slot:focus-within');
      // Keep a deliberate scroll position unless it would hide the focused task.
      const limit = region.scrollWidth - width;
      if (
        !initial &&
        !focused &&
        Math.abs(region.scrollLeft - Math.min(limit, automaticOffset)) > 1
      )
        return;
      const card = focused ?? region.querySelector<HTMLElement>('.team-timeline__slot');
      const morning = (lane.offsetWidth * 7.5) / 24;
      const margin = card ? Math.max(0, lane.offsetWidth - limit - card.offsetWidth) / 2 : 0;
      region.scrollLeft = card ? Math.max(0, card.offsetLeft - Math.min(20, margin)) : morning;
      automaticOffset = region.scrollLeft;
    };
    measure();
    let frame = 0;
    // Header height and backlog wrapping affect the region's own minimum height.
    // Apply both measurements outside the observer notification to avoid a loop.
    const observer = new ResizeObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    });
    // Position appointments during a viewport change, before the next paint.
    window.addEventListener('resize', measure);
    observer.observe(region);
    observer.observe(corner);
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [day, grid]);

  const { target, handlers, review, cancelDrop, confirmDrop } = useTimelineDrag(
    plan,
    manager && !pending,
    dayView,
    dates[0]!,
    submit,
  );
  return (
    <div
      className="team-timeline"
      ref={grid}
      {...handlers}
      onFocus={({ target, currentTarget }) => {
        if (
          target === currentTarget ||
          target.closest('dialog') ||
          !target.matches(':focus-visible')
        )
          return;
        // A sticky heading is already visible on its pinned axis.
        if (target.closest('.team-timeline__corner')) return;
        const pinned = target.closest('.team-timeline__person, .team-timeline__backlog-heading');
        const { scrollLeft, scrollTop } = currentTarget;
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (pinned || target.closest('[data-last-day]')) currentTarget.scrollLeft = scrollLeft;
        if (!pinned && !dayView && target.closest('[data-day-index]')) positionWeek(currentTarget);
        if (target.closest('.team-timeline__day-header')) currentTarget.scrollTop = scrollTop;
      }}
      key={dayView ? 'day' : 'week'}
      tabIndex={0}
      role="region"
      aria-label="Team-Zeitachse"
      aria-description={dayView ? fullDateFormat.format(days[0]!.calendarDate) : undefined}
      data-record="timeline"
    >
      {target?.kind === 'move' && (
        <div
          className="team-timeline__drop-hint"
          role="status"
          data-warning={target.warnings.length > 0 || undefined}
        >
          <strong>{target.name}</strong>
          {dateLabel(target.command.startAt.slice(0, 10))} · {target.command.startAt.slice(11)}–
          {target.endAt.slice(0, 10) !== target.command.startAt.slice(0, 10)
            ? timeLabel(target.endAt)
            : target.endAt.slice(11)}
          {target.warnings.map((warning) => (
            <span key={warning}>{warning}</span>
          ))}
        </div>
      )}
      {target?.kind === 'backlog' && (
        <div className="team-timeline__drop-hint" role="status">
          <strong>Nicht zugewiesen</strong>
          Zuweisung aufheben
        </div>
      )}
      {review && (
        <DropConfirmation
          title={review.title}
          automatic={review.automatic}
          placements={review.schedule?.placements.map((slot) => ({
            ...slot,
            personName: personLabel(plan.people, slot.personId),
          }))}
          person={review.name}
          startAt={review.command.startAt}
          endAt={review.endAt}
          warnings={review.warnings}
          cancel={cancelDrop}
          confirm={review.blocked ? undefined : confirmDrop}
        />
      )}
      <div
        className="team-timeline__grid"
        data-view={dayView ? 'day' : 'week'}
        style={{ '--timeline-days': dates.length } as CSSProperties}
      >
        <div className="team-timeline__corner">
          <div className="team-timeline__team-heading">
            <strong>Team</strong>
            {manager && (
              <button type="button" onClick={() => edit({ kind: 'person' })}>
                <span aria-hidden="true">+</span> Person hinzufügen
              </button>
            )}
          </div>
          <TimelineScroll grid={grid} dayView={dayView} />
          <label className="team-timeline__filter">
            <TimelineIcon name="search" />
            <input
              type="search"
              aria-label="Team filtern"
              placeholder="Filtern"
              value={filter}
              onChange={(event) => onFilter(event.target.value)}
            />
          </label>
        </div>
        {days.map(({ date, calendarDate, weekend }, index) => (
          <div
            className="team-timeline__day-header"
            key={date}
            data-day-index={index}
            data-weekend={weekend}
          >
            {dayView ? (
              <time
                dateTime={date}
                aria-current={date === today ? 'date' : undefined}
                className="team-timeline__day-heading"
              >
                <strong>{fullDateFormat.format(calendarDate)}</strong>
              </time>
            ) : (
              <button
                className="team-timeline__day-heading"
                data-record={'day-' + date}
                aria-current={date === today ? 'date' : undefined}
                aria-label={`Details ${weekdayFormat.format(calendarDate)}${date === today ? ' · Heute' : ''} ${shortDateFormat.format(calendarDate)}`}
                onClick={() => openDay(date)}
              >
                <strong>
                  {weekdayFormat.format(calendarDate)}
                  {date === today ? ' · Heute' : ''}{' '}
                </strong>
                <span>{shortDateFormat.format(calendarDate)}</span>
              </button>
            )}
            {dayView && (
              <div className="team-timeline__hours" aria-hidden="true">
                {hours.map((hour) => (
                  <span key={hour} style={{ insetInlineStart: dayPercent(hour * 60) }}>
                    {clockLabel(hour * 60)}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {people.map(({ person, name, tone }) => {
          const personAssignments = plan.assignments
            .filter((assignment) => assignment.personId === person.id)
            .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.endAt.localeCompare(b.endAt));
          const week = dayView ? [] : layoutWeek(personAssignments, dates[0]!);
          const trackCount = week.reduce((count, item) => Math.max(count, item.row + 1), 0);
          function appointment(slot: DaySlot | WeekSlot) {
            const { assignment } = slot;
            const task = tasks.get(assignment.taskId);
            if (!task) return null;
            const editable = manager && task.status !== 'done' && task.status !== 'in_progress';
            return (
              <AssignmentCard
                key={assignmentKey(assignment)}
                task={task}
                assignment={assignment}
                name={name}
                date={day ?? assignment.startAt.slice(0, 10)}
                conflicts={conflicts[assignmentKey(assignment)] ?? []}
                editable={editable}
                pending={pending}
                activate={() =>
                  editable ? edit({ kind: 'move', id: task.id }) : showTask(task.id)
                }
                slot={slot}
              />
            );
          }
          return (
            <div
              className="team-timeline__row"
              data-tone={tone}
              data-role={person.role}
              key={person.id}
            >
              <div className="team-timeline__person">
                <TeamMember
                  plan={plan}
                  person={person}
                  dates={dates}
                  manager={manager}
                  actorId={actorId}
                  edit={edit}
                />
              </div>
              <div
                className={dayView ? 'team-timeline__day' : 'team-timeline__week'}
                style={
                  dayView
                    ? undefined
                    : {
                        gridTemplateRows: `minmax(5px,1fr) ${trackCount ? 'repeat(' + trackCount + ',auto)' : ''} minmax(var(--week-footer, 5px),1fr)`,
                      }
                }
              >
                {days.map(({ date, start, end, weekend }, index) => {
                  const window = availableWindow(plan, person.id, date);
                  const items = personAssignments.filter(
                    (assignment) => assignment.startAt < end && assignment.endAt > start,
                  );
                  const dropHere =
                    target?.kind === 'move' &&
                    target.command.personId === person.id &&
                    target.command.startAt < end &&
                    target.endAt > start;
                  const dropPosition =
                    dropHere && (dayView || target.command.startAt >= start)
                      ? dayPercent(
                          target.command.startAt < start
                            ? 0
                            : clockMinutes(target.command.startAt.slice(11)),
                        )
                      : undefined;
                  const hasContent = items.length > 0 || dayView || !window;
                  const slots = dayView ? layoutDay(items, date) : [];
                  return (
                    <div
                      className="team-timeline__lane"
                      key={date}
                      data-testid={`lane-${person.id}-${date}`}
                      data-date={date}
                      data-day-index={index}
                      data-person-id={person.id}
                      data-drop={dropPosition ? 'start' : dropHere || undefined}
                      data-weekend={weekend}
                      data-available={Boolean(window)}
                      data-conflict={items.some(
                        (item) => (conflicts[assignmentKey(item)]?.length ?? 0) > 0,
                      )}
                      style={
                        {
                          gridColumn: dayView ? undefined : index + 1,
                          '--drop-at': dropPosition,
                        } as CSSProperties
                      }
                      role={hasContent ? 'group' : undefined}
                      aria-label={hasContent ? `${name}, ${dateLabel(date)}` : undefined}
                      title={
                        window && !dayView
                          ? `Verfügbar ${window.startTime}–${window.endTime}`
                          : undefined
                      }
                    >
                      {dayView && window && (
                        <div
                          className="team-timeline__working-window"
                          style={{
                            insetInlineStart: dayPercent(clockMinutes(window.startTime)),
                            width: dayPercent(
                              clockMinutes(window.endTime) - clockMinutes(window.startTime),
                            ),
                          }}
                        />
                      )}
                      {slots.map(appointment)}
                      {!window && (
                        <span className="team-timeline__availability">Nicht verfügbar</span>
                      )}
                      {dayView && window && (
                        <span className="team-timeline__availability">
                          Verfügbar {window.startTime}–{window.endTime}
                        </span>
                      )}
                    </div>
                  );
                })}
                {week.map(appointment)}
              </div>
            </div>
          );
        })}
        {query && !people.length && (
          <p className="team-timeline__no-results" role="status">
            Keine Personen gefunden.
          </p>
        )}
        <div
          className="team-timeline__backlog-heading"
          data-backlog-dropzone
          data-drop={target?.kind === 'backlog' || undefined}
        >
          <div className="team-timeline__backlog-tools">
            <div className="team-timeline__backlog-summary">
              <span className="team-timeline__folder">
                <TimelineIcon name="folder" />
              </span>
              <div>
                <button
                  type="button"
                  className="plain metric-link"
                  onClick={showUnassigned}
                  aria-label="Nicht zugewiesen · Aufgaben anzeigen"
                >
                  Nicht zugewiesen
                </button>
                <span>
                  {backlog.length} {backlog.length === 1 ? 'Aufgabe' : 'Aufgaben'}
                </span>
              </div>
            </div>
            {paged && (
              <div className="team-timeline__backlog-pages">
                <PagePicker
                  page={range}
                  label="Gruppe"
                  onPage={(offset) => onBacklogPage(offset, backlog[offset]!.id)}
                />
              </div>
            )}
          </div>
        </div>
        <div
          className="team-timeline__backlog"
          data-backlog-dropzone
          data-drop={target?.kind === 'backlog' || undefined}
        >
          {manager && !canAssign && backlog.length > 0 && <FirstMember />}
          {backlog.slice(range.start, range.start + range.size).map((task) => (
            <button
              key={task.id}
              type="button"
              className="team-timeline__backlog-item"
              data-record={'backlog-' + task.id}
              data-task={task.id}
              draggable={canAssign && !pending}
              onClick={() => (canAssign ? edit({ kind: 'move', id: task.id }) : showTask(task.id))}
              aria-label={`${task.title}, ${formatTaskDuration(task.durationMinutes)} · ${priorityLabel[task.priority]}, ${canAssign ? 'aus Backlog einplanen' : 'Aufgabe anzeigen'}`}
            >
              <strong>{task.title}</strong>
              {task.note && (
                <small className="calendar-note" title={'Bemerkung: ' + task.note}>
                  Bemerkung: {task.note}
                </small>
              )}
              <span>
                {formatTaskDuration(task.durationMinutes)} · <Priority value={task.priority} />
              </span>
            </button>
          ))}
          {!backlog.length && <span>Alle aktiven Aufgaben sind eingeplant.</span>}
        </div>
      </div>
    </div>
  );
}
