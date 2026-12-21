import { useId } from 'react';
import { addMinutes, availableWindow, minutesBetween } from '../backend/domain/planner.ts';
import type { Assignment, Plan } from '../shared/planning.ts';
import { dateLabel, statusLabel } from './format.ts';
import { Icon } from './Icon.tsx';
import { placementDate } from './placement.ts';
import { Priority } from './Priority.tsx';
import { minutesPerDay } from './timelineLayout.ts';
import './my-week.css';

type PersonalTask = Plan['tasks'][number];
type PersonalAssignment = Assignment;

const hours = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const formatHours = (minutes: number) => `${hours.format(minutes / 60)} Std.`;
const spanKey = (assignment: PersonalAssignment) => `${assignment.startAt}/${assignment.endAt}`;

function DateTime({ value }: { value: string }) {
  return (
    <time className="my-week__moment" dateTime={value}>
      {placementDate(value)} {value.slice(11)}
    </time>
  );
}

function PersonalTaskCard({
  task,
  assignments,
  project,
  openTask,
}: {
  task: PersonalTask;
  assignments: PersonalAssignment[];
  project: string;
  openTask: (taskId: string) => void;
}) {
  const progress = task.status === 'in_progress' || task.status === 'done' ? task.status : 'open';
  const draft =
    task.status === 'proposed' || assignments.some((entry) => entry.state === 'proposed');
  const shares = new Set(assignments.map((entry) => entry.sharePercent));
  const commonShare = shares.size === 1 ? assignments[0]?.sharePercent : undefined;

  return (
    <article className="my-week__task">
      <div>
        <h4 className="my-week__task-title">
          <button
            type="button"
            data-record={`my-week-task-${task.id}`}
            onClick={() => openTask(task.id)}
          >
            {task.title}
            <Icon name="next" />
          </button>
        </h4>
        <p className="my-week__project">{project}</p>
        <div className="my-week__badges">
          <span className="my-week__badge" data-progress={progress}>
            {statusLabel[progress]}
          </span>
          {draft && <span className="my-week__badge my-week__draft">Entwurf</span>}
          <Priority value={task.priority} />
        </div>
      </div>
      <dl className="my-week__facts">
        <div>
          <dt>Fälligkeit</dt>
          <dd>{task.dueAt ? <DateTime value={task.dueAt} /> : 'Keine Frist'}</dd>
        </div>
        {commonShare !== undefined && (
          <div>
            <dt>Mein Arbeitsanteil</dt>
            <dd>{commonShare} %</dd>
          </div>
        )}
      </dl>
      <dl className="my-week__facts">
        <div>
          <dt>Geplante Abschnitte</dt>
          <dd>
            <ul className="my-week__segments">
              {assignments.map((assignment) => (
                <li key={spanKey(assignment)}>
                  <DateTime value={assignment.startAt} /> – <DateTime value={assignment.endAt} />
                  <small>
                    {formatHours(minutesBetween(assignment.startAt, assignment.endAt))}
                    {commonShare === undefined && assignment.sharePercent !== undefined && (
                      <> · {assignment.sharePercent} % Arbeitsanteil</>
                    )}
                  </small>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>
      {task.note?.trim() && (
        <dl className="my-week__facts my-week__note">
          <div>
            <dt>Bemerkung</dt>
            <dd>{task.note}</dd>
          </div>
        </dl>
      )}
    </article>
  );
}

export function MyWeek({
  plan,
  actorId,
  startDate,
  openTask,
}: {
  plan: Plan;
  actorId: string;
  startDate: string;
  openTask: (taskId: string) => void;
}) {
  const headingId = useId();
  const tasksHeadingId = useId();
  const start = `${startDate}T00:00`;
  const end = addMinutes(start, 7 * minutesPerDay);
  const tasksById = new Map<string, PersonalTask>(plan.tasks.map((task) => [task.id, task]));
  const projectNames = new Map(plan.projects?.map((project) => [project.id, project.name]));
  const appointments = plan.assignments
    .filter((entry) => entry.personId === actorId && entry.startAt < end && entry.endAt > start)
    .flatMap((assignment: PersonalAssignment) => {
      const task = tasksById.get(assignment.taskId);
      return task ? [{ task, assignment }] : [];
    })
    .sort(
      (a, b) =>
        a.assignment.startAt.localeCompare(b.assignment.startAt) ||
        a.assignment.endAt.localeCompare(b.assignment.endAt) ||
        a.task.id.localeCompare(b.task.id),
    );
  const tasks = new Map<PersonalTask, PersonalAssignment[]>();
  for (const { task, assignment } of appointments) {
    const sections = tasks.get(task);
    if (sections) sections.push(assignment);
    else tasks.set(task, [assignment]);
  }
  const days = Array.from({ length: 7 }, (_, index) => {
    const from = addMinutes(start, index * minutesPerDay);
    const to = addMinutes(from, minutesPerDay);
    const date = from.slice(0, 10);
    const window = availableWindow(plan, actorId, date);
    const workMinutes = window
      ? minutesBetween(`${date}T${window.startTime}`, `${date}T${window.endTime}`)
      : 0;
    return {
      date,
      from,
      to,
      window,
      workMinutes,
      exception: plan.exceptions.some((entry) => entry.personId === actorId && entry.date === date),
      appointments: appointments.filter(
        ({ assignment }) => assignment.startAt < to && assignment.endAt > from,
      ),
    };
  });

  return (
    <section className="my-week" aria-labelledby={headingId}>
      <header className="my-week__header">
        <h2 id={headingId}>Meine Woche</h2>
        <p className="my-week__hours">
          Geplante Arbeitszeit{' '}
          <strong>{formatHours(days.reduce((sum, day) => sum + day.workMinutes, 0))}</strong>
        </p>
      </header>
      <ol className="my-week__days" aria-label="Wochenkalender">
        {days.map(({ date, from, to, window, workMinutes, exception, appointments }) => (
          <li className="my-week__day" key={date} data-working={Boolean(window)}>
            <div className="my-week__day-heading">
              <h3>
                <time dateTime={date}>{dateLabel(date)}</time>
              </h3>
              <p className="my-week__work">
                {window ? (
                  <>
                    <span className="visually-hidden">Arbeitszeit </span>
                    <span className="my-week__clock">
                      {window.startTime}–{window.endTime} Uhr
                    </span>
                    <small>
                      {formatHours(workMinutes)}
                      {workMinutes > 0 && workMinutes <= 240 && ' · Halbtags'}
                      {exception && ' · Ausnahme'}
                    </small>
                  </>
                ) : exception ? (
                  'Abwesend'
                ) : (
                  'Keine Arbeitszeit'
                )}
              </p>
            </div>
            {appointments.length ? (
              <ul className="my-week__appointments" aria-label="Geplante Termine">
                {appointments.map(({ task, assignment }) => {
                  const rangeStart =
                    assignment.startAt < from ? '00:00' : assignment.startAt.slice(11);
                  const rangeEnd = assignment.endAt >= to ? '24:00' : assignment.endAt.slice(11);
                  return (
                    <li key={`${task.id}/${spanKey(assignment)}`}>
                      <button
                        type="button"
                        className="my-week__appointment"
                        data-state={assignment.state}
                        onClick={() => openTask(task.id)}
                      >
                        <span className="my-week__clock">
                          {rangeStart}–{rangeEnd} Uhr
                        </span>
                        <span>{task.title}</span>
                        {assignment.state === 'proposed' && <small>Entwurf</small>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="my-week__empty-day">Keine Termine</p>
            )}
          </li>
        ))}
      </ol>

      <section className="my-week__tasks" aria-labelledby={tasksHeadingId}>
        <h3 id={tasksHeadingId}>Meine Aufgaben</h3>
        {tasks.size ? (
          <div className="my-week__task-list">
            {Array.from(tasks, ([task, assignments]) => (
              <PersonalTaskCard
                key={task.id}
                task={task}
                assignments={assignments}
                project={(task.projectId && projectNames.get(task.projectId)) || 'Ohne Projekt'}
                openTask={openTask}
              />
            ))}
          </div>
        ) : (
          <p className="my-week__empty-tasks">Für diese Woche sind keine Aufgaben zugeteilt.</p>
        )}
      </section>
    </section>
  );
}
