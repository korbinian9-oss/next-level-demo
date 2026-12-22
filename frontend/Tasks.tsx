import { Priority } from './Priority.tsx';
import { type MouseEvent, useId, useMemo, useRef, useState } from 'react';
import type { Command, Mutation, Plan } from '../shared/planning.ts';
import type { Editor } from './Editors.tsx';
import {
  comparePeople,
  compareTasks,
  formatPeriod,
  initials,
  personLabel,
  priorityLabel,
  statusLabel,
  planningLabel,
  workflowStatus,
} from './format.ts';
import {
  conflictsForTasks,
  emptyTaskFilters,
  shouldFocusSearch,
  matchesTask,
  unassigned,
  type TaskFilters,
} from './filters.ts';
import { FirstMember, hasTeamMembers } from './Team.tsx';
import { PagePicker, pageAt } from './PagePicker.tsx';
import { formatTaskDuration, placementDate } from './placement.ts';
import './placement.css';
import './tasks.css';

function groupAssignments(slots: Plan['assignments'], key: 'personId' | 'taskId') {
  const groups = new Map<string, Plan['assignments']>();
  for (const slot of slots) {
    const group = groups.get(slot[key]);
    if (group) group.push(slot);
    else groups.set(slot[key], [slot]);
  }
  return groups;
}

function TaskConflicts({ messages }: { messages: string[] }) {
  const visible = 3;
  const remaining = messages.length - visible;
  const items = messages.map((message) => (
    <li className="conflict-message" key={message}>
      <span aria-hidden="true">⚠</span> {message}
    </li>
  ));
  return (
    <>
      <ul className="task-conflicts" aria-label="Konflikte">
        {items.slice(0, visible)}
      </ul>
      {remaining > 0 && (
        <details className="task-conflict-details">
          <summary>
            {remaining === 1 ? '1 weiteren Konflikt' : `${remaining} weitere Konflikte`} anzeigen
          </summary>
          <ul className="task-conflicts">{items.slice(visible)}</ul>
        </details>
      )}
    </>
  );
}

export function Tasks({
  plan,
  role,
  actorId,
  filters,
  anchor,
  onPage,
  onFilter,
  showAppointment,
  reviewDraft,
  edit,
  submit,
}: {
  plan: Plan;
  role: Mutation['role'];
  actorId: string | undefined;
  filters: TaskFilters;
  anchor?: string;
  onPage: (taskId: string) => void;
  onFilter: (filters: TaskFilters) => void;
  showAppointment: (taskId: string, startAt: string, personId?: string) => void;
  reviewDraft: (taskId: string) => void;
  edit: (editor: Editor) => void;
  submit: (command: Command) => Promise<boolean>;
}) {
  const { conflictDates } = filters;
  const conflicts = useMemo(() => conflictsForTasks(plan, conflictDates), [plan, conflictDates]);
  const conflictLabel = conflictDates && 'Konflikte · ' + formatPeriod(conflictDates);
  const optionsId = useId();
  const [expanded, setExpanded] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  function focusFilters(event: MouseEvent) {
    (shouldFocusSearch(event) ? search : panel).current?.focus();
  }
  const toggle = useRef<HTMLButtonElement>(null);
  const { title, person: personFilter, priority, status } = filters;
  const peopleById = new Map(plan.people.map((person) => [person.id, person]));
  const assignmentsByTask = groupAssignments(plan.assignments, 'taskId');
  const projectsById = new Map(plan.projects?.map((project) => [project.id, project]));
  const tasksById = new Map(plan.tasks.map((t) => [t.id, t]));
  const { project = '', planning = '' } = filters;
  const selectedPerson =
    personFilter === unassigned || peopleById.has(personFilter) ? personFilter : '';
  const selected = [
    {
      field: 'person',
      label:
        selectedPerson === unassigned
          ? 'Nicht zugewiesen'
          : personLabel(plan.people, selectedPerson),
    },
    {
      field: 'project',
      label: project === unassigned ? 'Ohne Projekt' : projectsById.get(project)?.name,
    },
    { field: 'planning', label: planningLabel[planning as keyof typeof planningLabel] },
    { field: 'priority', label: priorityLabel[priority as keyof typeof priorityLabel] },
    { field: 'status', label: statusLabel[status as keyof typeof statusLabel] },
  ].filter((option) => option.label);
  const count = selected.length;
  const active = { ...filters, person: selectedPerson };
  const visibleTasks = plan.tasks
    .filter(
      (task) =>
        (!conflictDates || conflicts[task.id]) &&
        Object.values(
          matchesTask(task, assignmentsByTask.get(task.id)?.map((a) => a.personId) ?? [], active),
        ).every(Boolean),
    )
    .sort(compareTasks);
  const range = pageAt(
    visibleTasks.map((task) => task.id),
    anchor,
    50,
  );
  const currentTasks = visibleTasks.slice(range.start, range.start + range.size);
  const pages = (bottom: boolean) =>
    range.total > range.size && (
      <div
        className="tasks-pages"
        role="group"
        aria-label={bottom ? 'Aufgabenseiten unten' : 'Aufgabenseiten oben'}
      >
        <PagePicker
          page={range}
          label="Aufgabenseite"
          onPage={(offset) => onPage(visibleTasks[offset]!.id)}
        />
        {bottom && (
          <button type="button" className="plain metric-link" onClick={focusFilters}>
            Zu den Filtern
          </button>
        )}
      </div>
    );
  const manager = role === 'project_manager';
  const waiting = new Set(plan.unplanned.map((item) => item.taskId));
  const hasTeam = hasTeamMembers(plan);

  return (
    <section
      className="tasks-view"
      aria-label="Aufgaben"
      onFocus={({ target }) => {
        if (target.matches(':focus-visible')) {
          (target.closest('label') ?? target).scrollIntoView({ block: 'nearest' });
        }
      }}
    >
      <div
        className="tasks-filters"
        ref={panel}
        role="group"
        aria-label="Aufgaben filtern"
        tabIndex={-1}
        data-record="tasks"
        onKeyDown={(event) => {
          if (
            event.key === 'Escape' &&
            expanded &&
            toggle.current?.offsetWidth &&
            !(event.target instanceof HTMLInputElement)
          ) {
            event.preventDefault();
            setExpanded(false);
            toggle.current.focus();
          }
        }}
        onBlur={(event) => {
          // A wider layout replaces the filter trigger and chips with selects.
          // Only hand off focus when the current control actually disappears.
          const field = event.target.dataset.filter;
          if (!field || event.relatedTarget || event.target.offsetWidth) return;
          event.currentTarget
            .querySelector<HTMLSelectElement>('select[name="' + field + '"]')
            ?.focus();
        }}
      >
        <label>
          Aufgabentitel
          <input
            type="search"
            ref={search}
            data-record="task-filter"
            value={title}
            onChange={(event) => onFilter({ ...filters, title: event.target.value })}
          />
        </label>
        <button
          type="button"
          className="tasks-toggle"
          data-filter="person"
          ref={toggle}
          aria-expanded={expanded}
          aria-controls={optionsId}
          onClick={() => setExpanded(!expanded)}
        >
          Filter{count > 0 && <span className="counter">{count}</span>}
          <span aria-hidden="true" className="filter-chevron" />
        </button>
        <div id={optionsId} className="tasks-options" onFocus={() => setExpanded(true)}>
          {projectsById.size > 0 && (
            <label>
              Projekt
              <select
                name="project"
                value={project}
                onChange={(event) => onFilter({ ...filters, project: event.target.value })}
              >
                <option value="">Alle Projekte</option>
                <option value={unassigned}>Ohne Projekt</option>
                {[...projectsById.values()]
                  .sort((a, b) => a.name.localeCompare(b.name, 'de'))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Person
            <select
              name="person"
              value={selectedPerson}
              onChange={(event) => onFilter({ ...filters, person: event.target.value })}
            >
              <option value="">Alle Personen</option>
              <option value={unassigned}>Nicht zugewiesen</option>
              {plan.people.toSorted(comparePeople).map((person) => (
                <option key={person.id} value={person.id}>
                  {personLabel(plan.people, person.id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priorität
            <select
              name="priority"
              value={priority}
              onChange={(event) => onFilter({ ...filters, priority: event.target.value })}
            >
              <option value="">Alle Prioritäten</option>
              {Object.entries(priorityLabel).map(([priority, label]) => (
                <option key={priority} value={priority}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              name="status"
              value={status}
              onChange={(event) => onFilter({ ...filters, status: event.target.value })}
            >
              <option value="">Alle</option>
              {Object.entries(statusLabel).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Planung
            <select
              name="planning"
              value={planning}
              onChange={(event) => onFilter({ ...filters, planning: event.target.value })}
            >
              <option value="">Alle</option>
              {Object.entries(planningLabel).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!expanded && count > 0 && (
          <div className="tasks-selected">
            {selected.map(({ field, label }) => (
              <button
                key={field}
                data-filter={field}
                type="button"
                aria-label={label + ' als Filter entfernen'}
                onClick={() => {
                  onFilter({ ...active, [field]: '' });
                  toggle.current?.focus();
                }}
              >
                <span>{label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
        {(title || count > 0 || conflictLabel) && (
          <div className="tasks-results">
            {conflictLabel && (
              <button
                className="conflict-filter"
                type="button"
                aria-label={conflictLabel + ' als Filter entfernen'}
                onClick={(event) => {
                  onFilter({ ...active, conflictDates: undefined });
                  focusFilters(event);
                }}
              >
                {conflictLabel} <span aria-hidden="true">×</span>
              </button>
            )}
            <span role="status" tabIndex={-1} data-record="task-count">
              {visibleTasks.length} von {plan.tasks.length}{' '}
              {plan.tasks.length === 1 ? 'Aufgabe' : 'Aufgaben'}
            </span>
            <button
              type="button"
              className="plain"
              onClick={(event) => {
                onFilter(emptyTaskFilters);
                setExpanded(false);
                focusFilters(event);
              }}
            >
              Filter zurücksetzen
            </button>
          </div>
        )}
      </div>
      {manager && !hasTeam && plan.tasks.length > 0 && (
        <FirstMember add={() => edit({ kind: 'person' })} />
      )}
      {pages(false)}
      <div className="tasks-list">
        {visibleTasks.length === 0 && (
          <p role="status" className="tasks-empty">
            {conflictDates && !Object.keys(conflicts).length
              ? 'Keine Konflikte in diesem Zeitraum.'
              : plan.tasks.length
                ? 'Keine passenden Aufgaben.'
                : 'Noch keine Aufgaben vorhanden.'}
          </p>
        )}
        {currentTasks.map((task) => {
          const slots =
            assignmentsByTask
              .get(task.id)
              ?.toSorted((a, b) => a.startAt.localeCompare(b.startAt)) ?? [];
          const assignment = slots[0];
          const assignees = groupAssignments(slots, 'personId');
          const projectName = task.projectId && projectsById.get(task.projectId)?.name;
          const predecessors = task.dependsOn?.flatMap((id) => tasksById.get(id) ?? []) ?? [];
          const blocked = predecessors.find((t) => t.status !== 'done');
          const canSetStatus =
            assignment?.state === 'confirmed' &&
            (manager || (actorId && assignees.has(actorId))) &&
            task.status !== 'done' &&
            !blocked;
          const canEditTask = task.status !== 'in_progress' && task.status !== 'done';
          const messages = conflicts[task.id] ?? [];
          return (
            <article
              className="task-item"
              key={task.id}
              data-record={'tasks-' + task.id}
              tabIndex={-1}
              aria-label={task.title}
            >
              <div className="task-summary">
                {projectName && <div className="task-project">{projectName}</div>}
                <h2>{task.title}</h2>
                {predecessors.length > 0 && (
                  <div className="task-dependencies">
                    {blocked ? 'Wartet auf' : 'Nach'}{' '}
                    {predecessors
                      .filter((t) => !blocked || t.status !== 'done')
                      .map((t) => t.title)
                      .join(', ')}
                  </div>
                )}
                {task.note && (
                  <p className="task-note">
                    <strong>Bemerkung:</strong> {task.note}
                  </p>
                )}
                <div className="task-badges">
                  <Priority value={task.priority} />
                  <span className={`task-badge task-status-${workflowStatus(task)}`}>
                    <span className="task-badge-label">Status </span>
                    {statusLabel[workflowStatus(task)]}
                  </span>
                  {assignment && (
                    <span className="task-plan-state">{planningLabel[assignment.state]}</span>
                  )}
                </div>
              </div>
              <dl className="task-properties">
                <div>
                  <dt>Zugewiesen an</dt>
                  <dd>
                    {assignees.size
                      ? [...assignees].map(([id, parts]) => {
                          const assignee = peopleById.get(id)!;
                          const share = parts[0]?.sharePercent;
                          return (
                            <span key={id} className="task-assignee">
                              <span className="task-avatar" aria-hidden="true">
                                {initials(assignee.displayName)}
                              </span>
                              <span>
                                {personLabel(plan.people, id)}
                                {share !== undefined ? ' · ' + share + ' %' : ''}
                              </span>
                            </span>
                          );
                        })
                      : 'Nicht zugewiesen'}
                  </dd>
                </div>
                <div>
                  <dt>Dauer</dt>
                  <dd>{formatTaskDuration(task.durationMinutes)}</dd>
                </div>
                <div>
                  <dt>Fälligkeit</dt>
                  <dd>
                    {task.dueAt ? (
                      <time dateTime={task.dueAt}>
                        {placementDate(task.dueAt)}{' '}
                        <span className="task-clock">{task.dueAt.slice(11)} Uhr</span>
                      </time>
                    ) : (
                      'Ohne Frist'
                    )}
                    {task.dueAt && slots.some((slot) => slot.endAt > task.dueAt!) && (
                      <span className="task-late">Geplantes Ende nach Fälligkeit</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Geplanter Zeitraum</dt>
                  <dd>
                    {assignment ? (
                      <>
                        {slots.length > 1 ? (
                          <details className="task-slots">
                            <summary>{slots.length} Teiltermine</summary>
                            {slots.map((slot) => (
                              <button
                                type="button"
                                className="task-slot-link"
                                key={slot.personId + slot.startAt}
                                onClick={() =>
                                  showAppointment(task.id, slot.startAt, slot.personId)
                                }
                              >
                                {personLabel(plan.people, slot.personId)} ·{' '}
                                {placementDate(slot.startAt)} {slot.startAt.slice(11)}–
                                {slot.endAt.slice(11)} Uhr
                              </button>
                            ))}
                          </details>
                        ) : (
                          <button
                            type="button"
                            className="task-slot-link"
                            onClick={() => showAppointment(task.id, assignment.startAt)}
                          >
                            <span className="visually-hidden">{task.title} im Plan anzeigen, </span>
                            {placementDate(assignment.startAt)}{' '}
                            <span className="task-clock">
                              <time dateTime={assignment.startAt}>
                                {assignment.startAt.slice(11)}
                              </time>
                              {' – '}
                              <time dateTime={assignment.endAt} className="placement-endpoint">
                                {assignment.startAt.slice(0, 10) !==
                                  assignment.endAt.slice(0, 10) &&
                                  `${placementDate(assignment.endAt)} `}
                                {assignment.endAt.slice(11)} Uhr
                              </time>
                            </span>
                          </button>
                        )}
                        {assignment.isLocked && <span className="task-fixed">Fixiert</span>}
                      </>
                    ) : (
                      <>
                        Nicht eingeplant
                        {manager && waiting.has(task.id) && (
                          <button
                            type="button"
                            className="task-slot-link draft-link"
                            aria-label={'Zum Entwurf · ' + task.title}
                            aria-haspopup="dialog"
                            onClick={() => reviewDraft(task.id)}
                          >
                            Zum Entwurf
                          </button>
                        )}
                      </>
                    )}
                  </dd>
                </div>
              </dl>
              {messages.length > 0 && <TaskConflicts messages={messages} />}
              {(manager || canSetStatus) && (
                <div className="task-row-actions">
                  {manager && (
                    <>
                      <button
                        type="button"
                        disabled={!canEditTask}
                        onClick={() => edit({ kind: 'task', id: task.id })}
                        aria-label={`${task.title} bearbeiten`}
                      >
                        Bearbeiten
                      </button>
                      {hasTeam && (
                        <button
                          type="button"
                          disabled={!canEditTask}
                          onClick={() => edit({ kind: 'move', id: task.id })}
                          aria-label={`${task.title} ${assignment ? 'umplanen' : 'einplanen'}`}
                        >
                          {assignment ? 'Umplanen' : 'Einplanen'}
                        </button>
                      )}
                    </>
                  )}
                  {canSetStatus && (
                    <>
                      {task.status !== 'in_progress' && (
                        <button
                          type="button"
                          aria-description={task.title}
                          onClick={() =>
                            void submit({
                              type: 'setStatus',
                              taskId: task.id,
                              status: 'in_progress',
                            })
                          }
                        >
                          In Arbeit setzen
                        </button>
                      )}
                      <button
                        type="button"
                        aria-description={task.title}
                        onClick={() =>
                          void submit({ type: 'setStatus', taskId: task.id, status: 'done' })
                        }
                      >
                        Als erledigt markieren
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      {pages(true)}
    </section>
  );
}
