import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { addMinutes, berlinNow, evaluateConflictsAndWorkload } from '../backend/domain/planner.ts';
import { assignmentKey, planningStart, type Command, type Plan } from '../shared/planning.ts';
import { EditorDialog, type Editor } from './Editors.tsx';
import { Icon } from './Icon.tsx';
import { Modal } from './Modal.tsx';
import { Proposals } from './Proposals.tsx';
import {
  backlogTasks,
  emptyTaskFilters,
  filtersForTask,
  shouldFocusSearch,
  matchesSearch,
  unassigned,
} from './filters.ts';
import { MyWeek } from './MyWeek.tsx';
import { Projects } from './Projects.tsx';
import { Tasks } from './Tasks.tsx';
import { Timeline } from './Timeline.tsx';
import { Toolbar } from './Toolbar.tsx';
import type { SessionUser } from '../shared/session.ts';
import { Account } from './Account.tsx';
import { sessionPath } from './Login.tsx';
import { personLabel } from './format.ts';
import { usePlan } from './usePlan.ts';

const todayInBerlin = () => berlinNow(new Date()).slice(0, 10);

// The undo button disappears after a restore. Follow a single affected task,
// but keep the current view when an entire proposal was undone.
function restoredTask(before: Plan, after: Plan) {
  function slots(plan: Plan) {
    return new Map(
      plan.assignments.map(
        (item) =>
          [
            [
              assignmentKey(item),
              item.personId,
              item.startAt,
              item.endAt,
              item.state,
              item.isLocked,
              item.sharePercent,
            ].join('|'),
            item,
          ] as const,
      ),
    );
  }
  const previous = slots(before);
  const restored = slots(after);
  const changed = new Set<string>();
  let appointment: Plan['assignments'][number] | undefined;
  for (const [key, item] of restored) {
    if (!previous.has(key)) {
      appointment ??= item;
      changed.add(item.taskId);
    }
  }
  for (const [key, item] of previous) {
    if (!restored.has(key)) changed.add(item.taskId);
  }
  return { id: changed.size === 1 ? [...changed][0] : undefined, appointment };
}

export function Planning({ user, onSessionEnd }: { user: SessionUser; onSessionEnd: () => void }) {
  const {
    plan,
    loading,
    pending,
    submit,
    reload,
    loadError,
    writeError,
    clearError,
    unconfirmedRevision,
    activeUser,
  } = usePlan(user, onSessionEnd);
  const [today, setToday] = useState(todayInBerlin);
  const [periodStart, setPeriodStart] = useState(today);
  const [detailDay, setDetailDay] = useState<string>();
  const startDate = detailDay ?? periodStart;
  function setStartDate(date: string) {
    setDetailDay(undefined);
    setPeriodStart(date);
  }
  useEffect(() => {
    // A tab can stay open across midnight. Keep the chosen period in place.
    const update = () => setToday(todayInBerlin());
    update();
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [startDate]);
  const [view, setView] = useState<'timeline' | 'tasks' | 'mine'>(
    user.role === 'team_member' ? 'mine' : 'timeline',
  );
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [zoom, setZoom] = useState<'day' | 'week'>('week');
  const [editor, setEditor] = useState<Editor>();
  const [proposals, setProposals] = useState<{ taskId?: string }>();
  const [dirty, setDirty] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const editorFocus = useRef<HTMLElement | null>(null);
  function resumeEditor() {
    editorFocus.current?.focus();
  }
  useEffect(() => {
    if (!confirmLogout) resumeEditor();
  }, [confirmLogout]);
  const proposalTrigger = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const reveal = useRef<string | null>(null);
  const [taskFilters, setTaskFilters] = useState(emptyTaskFilters);
  const [taskAnchor, setTaskAnchor] = useState<string>();
  const [backlogPosition, setBacklogPosition] = useState(0);
  const [teamFilter, setTeamFilter] = useState('');
  const [notice, setNotice] = useState('');
  const manager = activeUser.role === 'project_manager';
  const restoreIssue = editor?.kind === 'restore' && plan?.restoreIssue;
  useEffect(() => {
    if (!manager) {
      setProposals(undefined);
      setProjectsOpen(false);
    }
  }, [manager]);
  const actorId = activeUser.role !== 'reader' ? activeUser.id : undefined;
  const days = zoom === 'week' || view === 'mine' ? 7 : 1;
  const dates = Array.from({ length: days }, (_, index) =>
    addMinutes(startDate + 'T00:00', index * 1440).slice(0, 10),
  );
  const stats = useMemo(
    () => plan && evaluateConflictsAndWorkload(plan, startDate, days),
    [plan, startDate, days],
  );
  const count = new Set(
    plan?.assignments.filter((entry) => entry.state === 'proposed').map((a) => a.taskId),
  ).size;
  const error = loadError || writeError;
  const busy = pending || loading || loggingOut;
  const disabled = busy || !plan || !!editor || !!loadError;

  // Wait for the dialog to close and its triggering control to return focus.
  useEffect(() => {
    if (busy || editor || proposals || !reveal.current) return;
    const refreshing = reveal.current === 'reload';
    const record = refreshing && loadError ? 'retry' : reveal.current;
    reveal.current = null;
    // A successful discard closes the dialog before the header button is enabled.
    if (record === 'proposals') {
      proposalTrigger.current?.focus();
      return;
    }
    // Loading disables the refresh button. Keep any deliberate move to the profile menu.
    if (refreshing && document.activeElement?.closest('.user-slot')) return;
    const element =
      workspace.current?.querySelector<HTMLElement>(
        `[data-record="${record}"], [data-slot="${record}"]`,
      ) ??
      (record.startsWith('tasks-')
        ? workspace.current?.querySelector<HTMLElement>('[data-record="task-count"]')
        : null);
    const row = element?.closest('.team-member') ?? element;
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    element?.focus({ preventScroll: true });
  }, [
    startDate,
    busy,
    editor,
    proposals,
    plan,
    view,
    zoom,
    taskFilters,
    taskAnchor,
    backlogPosition,
    loadError,
  ]);

  function refresh() {
    clearError();
    reveal.current = 'reload';
    setNotice('Plan aktualisiert.');
    reload();
  }

  function edit(next?: Editor) {
    editorFocus.current = null;
    setDirty(false);
    clearError();
    setEditor(next);
  }
  function requestLogout() {
    if (pending || loggingOut) return;
    setLogoutError('');
    if (dirty) setConfirmLogout(true);
    else void logOut();
  }

  async function logOut() {
    if (pending || loggingOut) return;
    setLoggingOut(true);
    setLogoutError('');
    try {
      const response = await fetch(sessionPath, {
        method: 'DELETE',
        headers: { 'X-Active-User': user.id },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status !== 204 && response.status !== 401) throw new Error();
      onSessionEnd();
    } catch {
      setLogoutError('Abmeldung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setLoggingOut(false);
    }
  }
  function showTasks(filter: 'open' | 'unassigned' | 'conflicts', event: MouseEvent) {
    setTaskAnchor(undefined);
    setTaskFilters({
      ...emptyTaskFilters,
      status: filter === 'open' ? 'open' : '',
      person: filter !== 'conflicts' ? unassigned : '',
      conflictDates: filter === 'conflicts' ? dates : undefined,
    });
    reveal.current = shouldFocusSearch(event) ? 'task-filter' : 'tasks';
    setView('tasks');
  }
  function showWeek(date: string, taskId?: string) {
    if (taskId) {
      setTeamFilter('');
      reveal.current = 'appointment-' + taskId;
    }
    setView('timeline');
    setZoom('week');
    setStartDate(planningStart.safeParse(date).success ? date : startDate);
  }
  function showAppointment(taskId: string, startAt: string, personId?: string, current = plan) {
    setTeamFilter('');
    const match =
      personId &&
      current?.assignments.find(
        (a) => a.taskId === taskId && a.personId === personId && a.startAt === startAt,
      );
    reveal.current = match ? assignmentKey(match) : 'appointment-' + taskId;
    const date = startAt.slice(0, 10);
    setView('timeline');
    if (!dates.includes(date) && planningStart.safeParse(date).success) setStartDate(date);
  }
  function showTask(current: Plan, id: string) {
    setTaskAnchor(id);
    setTaskFilters(filtersForTask(current, id, taskFilters));
    setView('tasks');
    reveal.current = 'tasks-' + id;
  }
  function revealTask(updated: Plan, id: string) {
    if (view === 'tasks') {
      setTaskAnchor(id);
      reveal.current = 'tasks-' + id;
    } else {
      setBacklogPosition(backlogTasks(updated).findIndex((task) => task.id === id));
      reveal.current = 'backlog-' + id;
    }
  }
  async function save(command: Command) {
    setNotice('');
    const updated = await submit(command);
    if (!updated || !plan) return false;
    if (command.type === 'savePerson' || command.type === 'saveTask') {
      const field = command.type === 'savePerson' ? 'people' : 'tasks';
      const known = new Set(plan[field].map((item) => item.id));
      const id = command.id ?? updated[field].find((item) => !known.has(item.id))?.id;
      if (field === 'people') {
        setView('timeline');
        const person = updated.people.find((item) => item.id === id);
        if (person && !matchesSearch(personLabel(updated.people, person.id), teamFilter))
          setTeamFilter('');
        if (id) reveal.current = 'people-' + id;
        if (!command.id && person?.role === 'team_member') {
          edit({ kind: 'availability', id: person.id, weekday: 1 });
          setNotice('Person hinzugefügt.');
          // Keep the dialog open for the setup step after saving the person.
          return false;
        }
      } else if (id) showTask(updated, id);
    }
    if (command.type === 'saveProject') {
      setProjectsOpen(false);
      setNotice('Projekt gespeichert.');
      return true;
    }
    if (command.type === 'distribute' || command.type === 'schedule') {
      const first = updated.assignments
        .filter((a) => a.taskId === command.taskId)
        .sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
      if (first) showAppointment(command.taskId, first.startAt, first.personId, updated);
    }
    if (command.type === 'move' && editor) showAppointment(command.taskId, command.startAt);
    if (
      command.type === 'saveRule' ||
      command.type === 'saveWorkweek' ||
      command.type === 'setUpWorkweek' ||
      command.type === 'saveException' ||
      command.type === 'clearException'
    ) {
      reveal.current = 'people-' + command.personId;
    }
    if (command.type === 'restore') {
      const { id, appointment } = restoredTask(plan, updated);
      if (!id) reveal.current = view;
      else if (view === 'timeline' && appointment)
        showAppointment(id, appointment.startAt, appointment.personId, updated);
      else revealTask(updated, id);
      setNotice('Letzter Planstand wiederhergestellt.');
      return true;
    }
    const returnedTask =
      command.type === 'discard'
        ? proposals?.taskId
        : command.type === 'backlog' || command.type === 'setStatus'
          ? command.taskId
          : undefined;
    if (returnedTask) revealTask(updated, returnedTask);
    else if (command.type === 'discard') reveal.current = 'proposals';
    setNotice(updated.revision === plan.revision ? 'Plan unverändert.' : 'Änderung gespeichert.');
    return true;
  }
  return (
    <>
      <header className="app-header">
        <h1 className="brand">
          <img src="/next-level.png" alt="" width="50" height="50" />
          Next-Level
        </h1>
        <span className="product">Teamplanung</span>
        {manager && (
          <div className="header-actions">
            <button
              disabled={disabled}
              onClick={() => {
                clearError();
                setProjectsOpen(true);
              }}
              aria-haspopup="dialog"
            >
              Projekte
            </button>
            <button
              ref={proposalTrigger}
              disabled={disabled}
              onClick={() => {
                clearError();
                setProposals({});
              }}
              aria-haspopup="dialog"
            >
              <Icon name="spark" />
              Planungsvorschläge{count > 0 && <span className="counter">{count}</span>}
            </button>
            <button disabled={disabled} className="primary" onClick={() => edit({ kind: 'task' })}>
              <Icon name="plus" />
              Neue Aufgabe
            </button>
          </div>
        )}
        <div className="user-slot">
          <Account
            user={activeUser}
            disabled={pending || loggingOut}
            onLogout={requestLogout}
            onDismiss={editor ? resumeEditor : undefined}
          />
        </div>
      </header>
      {logoutError && !confirmLogout && (
        <p className="error load-state" role="alert">
          {logoutError}
        </p>
      )}
      <main ref={workspace} inert={!!editor && !restoreIssue}>
        <div className="visually-hidden" role="status">
          {pending && 'Änderung wird gespeichert …'}
          {loading && plan && 'Plan wird aktualisiert …'}
          {!busy && !error && notice}
        </div>
        {loading && !plan && (
          <p className="load-state" role="status">
            Plan wird geladen …
          </p>
        )}
        {error && !editor && !proposals && (
          <div className="error load-state" role="alert">
            {error}{' '}
            <button data-record="retry" disabled={busy} onClick={refresh}>
              Erneut versuchen
            </button>
          </div>
        )}
        {plan && stats && (
          <fieldset className="workspace" disabled={busy || !!loadError} aria-busy={busy}>
            <Toolbar
              view={view}
              personal={!!actorId}
              setView={(next) => {
                if (next === 'mine') {
                  setZoom('week');
                  setStartDate(startDate);
                }
                setView(next);
              }}
              dates={dates}
              setDate={(date) => {
                if (timeline.current && zoom === 'week') timeline.current.scrollLeft = 0;
                setStartDate(date);
              }}
              setZoom={(next) => {
                if (next === 'week' && detailDay) {
                  reveal.current = 'day-' + detailDay;
                  setDetailDay(undefined);
                }
                setZoom(next);
              }}
              open={plan.tasks.filter((t) => t.status === 'open').length}
              showOpen={(event) => showTasks('open', event)}
              showConflicts={(event) => showTasks('conflicts', event)}
              stats={stats}
              reload={refresh}
              restoreBlocked={!!plan.restoreIssue}
              restore={
                manager && (plan.canRestore || plan.restoreIssue)
                  ? () => edit({ kind: 'restore' })
                  : undefined
              }
            />
            <div className="surface">
              {view === 'mine' && actorId ? (
                <MyWeek
                  plan={plan}
                  actorId={actorId}
                  startDate={startDate}
                  openTask={(id) => showTask(plan, id)}
                />
              ) : view !== 'tasks' ? (
                <Timeline
                  grid={timeline}
                  filter={teamFilter}
                  onFilter={setTeamFilter}
                  showUnassigned={(event) => showTasks('unassigned', event)}
                  showTask={(id) => showTask(plan, id)}
                  backlogPosition={backlogPosition}
                  onBacklogPage={(position, taskId) => {
                    reveal.current = 'backlog-' + taskId;
                    setBacklogPosition(position);
                  }}
                  openDay={(date) => {
                    reveal.current = 'timeline';
                    setDetailDay(date);
                    setZoom('day');
                  }}
                  plan={plan}
                  dates={dates}
                  today={today}
                  conflicts={stats.slotConflicts}
                  manager={manager}
                  actorId={actorId}
                  pending={busy}
                  submit={save}
                  edit={edit}
                />
              ) : (
                <Tasks
                  filters={taskFilters}
                  anchor={taskAnchor}
                  onPage={(taskId) => {
                    reveal.current = 'tasks-' + taskId;
                    setTaskAnchor(taskId);
                  }}
                  onFilter={(next) => {
                    setTaskAnchor(undefined);
                    setTaskFilters(next);
                  }}
                  showAppointment={showAppointment}
                  reviewDraft={(taskId) => {
                    clearError();
                    setProposals({ taskId });
                  }}
                  plan={plan}
                  role={activeUser.role}
                  actorId={actorId}
                  edit={edit}
                  submit={save}
                />
              )}
            </div>
          </fieldset>
        )}
      </main>
      {plan && manager && projectsOpen && (
        <Projects
          plan={plan}
          close={() => {
            clearError();
            setProjectsOpen(false);
          }}
          submit={save}
          pending={busy}
          error={error}
        />
      )}
      {plan && manager && proposals && (
        <Proposals
          plan={plan}
          startDate={startDate}
          selectedTask={proposals.taskId}
          retryLoad={loadError ? reload : undefined}
          submit={save}
          showWeek={showWeek}
          pending={busy}
          error={error}
          close={() => {
            clearError();
            setProposals(undefined);
          }}
          showTask={(id) => {
            setProposals(undefined);
            showTask(plan, id);
          }}
          setupHours={(id) => {
            setProposals(undefined);
            setTeamFilter('');
            setView('timeline');
            edit({ kind: 'availability', id, weekday: 1 });
          }}
          addMember={() => {
            setProposals(undefined);
            edit({ kind: 'person' });
          }}
          restore={() => {
            setProposals(undefined);
            edit({ kind: 'restore' });
          }}
        />
      )}
      {restoreIssue && (
        <Modal title="Rücknahme derzeit nicht möglich" close={() => edit()}>
          <p>{restoreIssue}</p>
          <div className="dialog-actions">
            <button type="button" onClick={() => edit()}>
              Zum Plan
            </button>
          </div>
        </Modal>
      )}
      {plan && editor && !restoreIssue && (
        <EditorDialog
          key={editor.kind}
          editor={editor}
          role={activeUser.role}
          unconfirmedRevision={unconfirmedRevision}
          retryLoad={loadError ? reload : undefined}
          plan={plan}
          today={startDate}
          pending={busy}
          error={error}
          submit={save}
          close={() => edit()}
          editorFocus={editorFocus}
          reviewProposal={
            dirty
              ? undefined
              : (taskId) => {
                  reveal.current = (view === 'tasks' ? 'tasks-' : 'appointment-') + taskId;
                  edit();
                  setProposals({ taskId });
                }
          }
          onDirty={() => setDirty(true)}
        />
      )}
      {confirmLogout && (
        <Modal
          title="Ungespeicherte Eingaben"
          descriptionId="logout-confirmation"
          close={() => setConfirmLogout(false)}
          pending={loggingOut}
        >
          <p id="logout-confirmation">Eingaben verwerfen und abmelden?</p>
          {logoutError && (
            <p className="error" role="alert">
              {logoutError}
            </p>
          )}
          <div className="dialog-actions">
            <button disabled={loggingOut} onClick={() => setConfirmLogout(false)}>
              Weiter bearbeiten
            </button>
            <button className="primary" disabled={loggingOut} onClick={() => void logOut()}>
              Verwerfen und abmelden
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
