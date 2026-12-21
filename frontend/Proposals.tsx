import { Priority } from './Priority.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Plan, Command, Slot } from '../shared/planning.ts';
import { InputField } from './InputField.tsx';
import { latestPlanningStart } from '../shared/planning.ts';
import {
  addMinutes,
  automaticApprovalPlan,
  berlinNow,
  deadlineNote,
  proposalProblem,
} from '../backend/domain/planner.ts';
import { compareTasks, dateLabel, personLabel } from './format.ts';
import { FirstMember, hasTeamMembers } from './Team.tsx';
import { PagePicker, pageAt } from './PagePicker.tsx';
import { Modal } from './Modal.tsx';
import { formatTaskDuration, placementDate } from './placement.ts';
import './placement.css';

export function Proposals({
  plan,
  startDate,
  selectedTask,
  retryLoad,
  pending,
  error,
  submit,
  close,
  showWeek,
  restore,
  addMember,
  setupHours,
  showTask,
}: {
  plan: Plan;
  startDate: string;
  selectedTask?: string;
  retryLoad?: () => void;
  pending: boolean;
  error: string;
  submit: (command: Command) => Promise<boolean>;
  close: () => void;
  showWeek: (date: string, taskId?: string) => void;
  restore: () => void;
  addMember: () => void;
  setupHours: (personId: string) => void;
  showTask: (taskId: string) => void;
}) {
  const [date, setDate] = useState(startDate);
  const [retryWeek, setRetryWeek] = useState(false);
  const { unplanned, drafts, checks, entries, blocked } = useMemo(() => {
    const tasks = new Map(plan.tasks.map((task) => [task.id, task]));
    const drafts = plan.assignments.filter((entry) => entry.state === 'proposed');
    const automatic = automaticApprovalPlan(plan);
    const checks = drafts
      .map((assignment) => ({
        assignment,
        task: tasks.get(assignment.taskId),
        problem: proposalProblem(assignment.isManual ? plan : automatic, assignment, assignment),
      }))
      .sort((a, b) => (a.task && b.task ? compareTasks(a.task, b.task) : 0));
    const unplanned = plan.unplanned
      .map((item) => ({ ...item, task: tasks.get(item.taskId) }))
      .sort((a, b) => (a.task && b.task ? compareTasks(a.task, b.task) : 0));
    // Approval applies to the complete draft even if its first conflict is on a later page.
    const blocked = checks.find(({ assignment, problem }) => !assignment.isManual && problem);
    const entries = [
      ...checks.map((item) => item.assignment.taskId),
      ...unplanned.map((item) => item.taskId),
    ];
    return { unplanned, drafts, checks, entries, blocked };
  }, [plan]);
  const projectNames = new Map(plan.projects?.map((project) => [project.id, project.name]));
  const taskNames = new Map(plan.tasks.map((task) => [task.id, task.title]));
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!pending && error) {
      const message = alert.current;
      (message?.querySelector('button') ?? message)?.focus();
    }
  }, [pending, error]);
  const actions = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState(selectedTask);
  const range = pageAt(entries, anchor, 20);
  const { start, size } = range;
  const paged = entries.length > size;
  // Scheduled items come first. Use the same page boundary for both parts of the list.
  const waiting = unplanned.slice(
    Math.max(0, start - checks.length),
    Math.max(0, start + size - checks.length),
  );
  const sharedReason =
    waiting.length > 1 && waiting.every((item) => item.reason === waiting[0]?.reason);
  const now = berlinNow(new Date());
  const shown = checks.slice(start, start + size).map((item) => ({
    ...item,
    alternativeProblem:
      item.assignment.alternative &&
      proposalProblem(plan, item.assignment, item.assignment.alternative, now),
  }));
  const list = useRef<HTMLDivElement>(null);
  const [focusTask, setFocusTask] = useState(selectedTask);
  function jump(taskId: string) {
    setAnchor(taskId);
    setFocusTask(taskId);
  }
  useEffect(() => {
    if (pending || !focusTask) return;
    const item = list.current?.querySelector<HTMLElement>(
      focusTask === 'first' ? '[data-proposal]' : `[data-proposal="${focusTask}"]`,
    );
    item?.focus({ preventScroll: true });
    item?.scrollIntoView({ block: 'start', inline: 'nearest' });
    setFocusTask(undefined);
  }, [pending, focusTask]);
  const hasDraft = drafts.length + plan.unplanned.length > 0;
  const firstWithoutHours = waiting.length
    ? plan.people.find(
        (person) =>
          person.role === 'team_member' &&
          !plan.rules.some((rule) => rule.personId === person.id) &&
          !plan.exceptions.some((item) => item.personId === person.id && item.startTime),
      )
    : undefined;
  const configureHours = firstWithoutHours && (
    <button
      className="plain proposal-hours"
      type="button"
      onClick={() => setupHours(firstWithoutHours.id)}
    >
      Arbeitszeit für {personLabel(plan.people, firstWithoutHours.id)} einrichten
    </button>
  );
  const open = plan.tasks.filter((task) => task.status === 'open').length;
  const describe = (slot: Slot) => {
    const start = slot.startAt.slice(0, 10);
    const crossesDate = start !== slot.endAt.slice(0, 10);
    return (
      <span className="slot">
        {personLabel(plan.people, slot.personId)} ·{' '}
        {crossesDate ? (
          <>
            <time dateTime={slot.startAt} className="placement-endpoint">
              {placementDate(slot.startAt)}, {slot.startAt.slice(11)}
            </time>
            {' – '}
            <time dateTime={slot.endAt} className="placement-endpoint">
              {placementDate(slot.endAt)}, {slot.endAt.slice(11)} Uhr
            </time>
          </>
        ) : (
          <>
            {dateLabel(start)}
            {start.slice(0, 4)} ·{' '}
            <span className="slot-time">
              {slot.startAt.slice(11)}–{slot.endAt.slice(11)}
            </span>
          </>
        )}
      </span>
    );
  };
  async function decide(type: 'accept' | 'discard') {
    if (await submit({ type })) {
      if (type === 'accept') reveal();
      close();
    }
  }
  function reveal(taskId = selectedTask) {
    const target =
      drafts.find((item) => item.taskId === taskId) ??
      drafts.slice().sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
    const first = target?.startAt.slice(0, 10);
    const visible =
      first &&
      first >= startDate &&
      first < addMinutes(startDate + 'T00:00', 7 * 1440).slice(0, 10);
    showWeek(first && !visible ? first : startDate, target?.taskId);
  }
  return (
    <Modal title="Planungsvorschläge" className="proposals" pending={pending} close={close}>
      {error && (
        <p className="error editor-error" role="alert" ref={alert} tabIndex={-1}>
          {error}
          {retryLoad && (
            <button type="button" disabled={pending} onClick={retryLoad}>
              Plan erneut laden
            </button>
          )}
        </p>
      )}
      <fieldset disabled={pending || !!retryLoad}>
        {!hasDraft || (retryWeek && !drafts.length) ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (await submit({ type: 'generate', startDate: date })) {
                setRetryWeek(false);
                showWeek(date);
                setAnchor(undefined);
                setFocusTask('first');
              }
            }}
          >
            <p>
              {open
                ? open === 1
                  ? '1 offene Aufgabe'
                  : open + ' offene Aufgaben'
                : 'Alle Aufgaben sind bereits eingeplant.'}
            </p>
            {open > 0 &&
              (!hasTeamMembers(plan) ? (
                <FirstMember add={addMember} />
              ) : (
                <div className="proposal-start">
                  <InputField
                    label="Woche ab"
                    autoFocus={retryWeek}
                    type="date"
                    min="0001-01-01"
                    max={latestPlanningStart}
                    required
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                  />
                  <button type="submit" className="primary">
                    Planungsvorschlag erstellen
                  </button>
                </div>
              ))}
            {hasDraft && (
              <button
                type="button"
                className="plain restore-link"
                onClick={() => {
                  setRetryWeek(false);
                  setFocusTask('first');
                }}
              >
                Zurück zum Ergebnis
              </button>
            )}
          </form>
        ) : (
          <>
            <div className="proposal-summary" role="group" aria-label="Ergebnis der Planung">
              <strong>{drafts.length} eingeplant</strong>
              <span>
                {formatTaskDuration(
                  checks.reduce((sum, item) => sum + (item.task?.durationMinutes ?? 0), 0),
                )}{' '}
                Aufwand
              </span>
              <span>{plan.unplanned.length} ohne Termin</span>
              {checks.some((item) => item.problem) && (
                <span className="warning">
                  {checks.filter((item) => item.problem).length} mit Konflikt
                </span>
              )}
            </div>
            {paged && (
              <div className="proposal-pages" role="group" aria-label="Vorschlagsseiten">
                <PagePicker
                  page={range}
                  label="Vorschlagsseite"
                  onPage={(offset) => jump(entries[offset]!)}
                />
                <div>
                  {plan.unplanned.length > 0 && (
                    <button
                      type="button"
                      className="plain metric-link"
                      onClick={() => jump(entries[entries.length - plan.unplanned.length]!)}
                    >
                      {plan.unplanned.length} ohne Termin
                    </button>
                  )}
                  <button
                    type="button"
                    className="plain metric-link"
                    onClick={() =>
                      actions.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
                    }
                  >
                    Zu den Aktionen
                  </button>
                </div>
              </div>
            )}
            <div ref={list} className="proposal-list" key={start}>
              {shown.map(({ assignment, task, problem, alternativeProblem }) => (
                <article className="proposal" key={assignment.taskId}>
                  <h3
                    tabIndex={-1}
                    data-proposal={assignment.taskId}
                    aria-describedby={'proposal-' + assignment.taskId}
                  >
                    {task?.title}
                  </h3>
                  {task?.projectId && (
                    <div className="task-project">
                      {projectNames.get(task.projectId)}
                      {task.dependsOn?.length
                        ? ' · Nach ' + task.dependsOn.map((id) => taskNames.get(id)).join(', ')
                        : ''}
                    </div>
                  )}
                  {task?.note && <p className="task-note">{task.note}</p>}
                  <div id={'proposal-' + assignment.taskId}>
                    {drafts.length > 1 ? (
                      <button
                        type="button"
                        className="plain proposal-slot"
                        onClick={() => {
                          reveal(assignment.taskId);
                          close();
                        }}
                      >
                        <span className="visually-hidden">{task?.title} im Plan anzeigen, </span>
                        {describe(assignment)}
                      </button>
                    ) : (
                      describe(assignment)
                    )}
                    {problem ? (
                      <p className="error">{problem}</p>
                    ) : (
                      <p className="reason">{assignment.reason}</p>
                    )}
                  </div>
                  {assignment.alternative && !assignment.isLocked && (
                    <details>
                      <summary>Alternative anzeigen</summary>
                      {describe(assignment.alternative)}
                      {alternativeProblem ? (
                        <p className="error">{alternativeProblem}</p>
                      ) : (
                        task?.dueAt && (
                          <p>{deadlineNote(task.dueAt, assignment.alternative.endAt)}</p>
                        )
                      )}
                      <button
                        disabled={!!alternativeProblem}
                        onClick={async () => {
                          if (await submit({ type: 'alternative', taskId: assignment.taskId })) {
                            jump(assignment.taskId);
                          }
                        }}
                      >
                        Alternative verwenden
                      </button>
                    </details>
                  )}
                </article>
              ))}
              {waiting.map((item, index) => (
                <p
                  className={sharedReason ? 'proposal-waiting' : 'error'}
                  key={item.taskId}
                  tabIndex={-1}
                  data-proposal={item.taskId}
                >
                  {sharedReason && index === 0 && (
                    <span className="error proposal-shared">
                      <span className="proposal-reason" id="proposal-shortage">
                        {item.reason}
                      </span>
                      {configureHours}
                    </span>
                  )}
                  <button
                    className="plain proposal-task"
                    type="button"
                    aria-label={item.task?.title + ' · Aufgabe anzeigen'}
                    aria-describedby={
                      sharedReason ? 'proposal-shortage' : 'proposal-shortage-' + item.taskId
                    }
                    onClick={() => showTask(item.taskId)}
                  >
                    {item.task?.title}
                  </button>
                  {item.task && (
                    <>
                      {item.task.projectId && (
                        <span className="task-project">
                          {' '}
                          · {projectNames.get(item.task.projectId)}
                        </span>
                      )}
                      {!sharedReason && ' · '}
                      <span>{formatTaskDuration(item.task.durationMinutes)}</span>{' '}
                      <Priority value={item.task.priority} />
                    </>
                  )}
                  {!sharedReason && (
                    <>
                      <span id={'proposal-shortage-' + item.taskId} className="proposal-reason">
                        {item.reason}
                      </span>
                      {index === 0 && configureHours}
                    </>
                  )}
                </p>
              ))}
            </div>
            {blocked && (
              <button
                type="button"
                className="plain restore-link"
                onClick={() => jump(blocked.assignment.taskId)}
              >
                Konflikt im Vorschlag anzeigen
              </button>
            )}
            <div className="dialog-actions" ref={actions}>
              {!!drafts.length && (
                <button
                  className="plain"
                  onClick={() => {
                    reveal();
                    close();
                  }}
                >
                  Im Plan ansehen
                </button>
              )}
              {!drafts.length && (
                <button className="plain" type="button" onClick={() => setRetryWeek(true)}>
                  Neu planen
                </button>
              )}
              <button onClick={() => void decide('discard')}>
                {paged ? 'Alle verwerfen' : 'Verwerfen'}
              </button>
              {!!drafts.length && (
                <button
                  className="primary"
                  disabled={!!blocked}
                  onClick={() => void decide('accept')}
                >
                  {paged ? `Alle ${drafts.length} übernehmen` : 'Übernehmen'}
                </button>
              )}
            </div>
          </>
        )}
        {!hasDraft && plan.canRestore && (
          <button className="restore-link plain" onClick={restore}>
            Letzten Planstand wiederherstellen
          </button>
        )}
      </fieldset>
    </Modal>
  );
}
