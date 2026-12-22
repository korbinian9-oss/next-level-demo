import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { personLabel } from './format.ts';
import { formatTaskDuration, placementDate, previewPlacement } from './placement.ts';
import { previewDistribution } from '../backend/domain/distribution.ts';
import { deadlineNote } from '../backend/domain/planner.ts';
import { keepDialogFocus, Modal } from './Modal.tsx';
import { InputField } from './InputField.tsx';
import { AvailabilityFields, useAvailabilityDraft } from './AvailabilityFields.tsx';
import { CapacityFields } from './CapacityFields.tsx';
import { editorReview } from './editorReview.ts';
import type { Command, Plan, Mutation } from '../shared/planning.ts';
import { MoveFields } from './MoveFields.tsx';
import { TaskFields } from './TaskFields.tsx';

export type Editor =
  | { kind: 'task' | 'person'; id?: string }
  | { kind: 'move'; id: string }
  | { kind: 'availability'; id: string; weekday?: number; date?: string }
  | { kind: 'restore' };
export function EditorDialog({
  editor,
  role,
  retryLoad,
  unconfirmedRevision,
  plan: current,
  today,
  pending,
  error,
  submit,
  close,
  reviewProposal,
  onDirty,
  editorFocus,
}: {
  editor: Editor;
  role: Mutation['role'];
  retryLoad?: () => void;
  unconfirmedRevision?: number;
  plan: Plan;
  today: string;
  pending: boolean;
  error: string;
  submit: (command: Command) => Promise<boolean>;
  close: () => void;
  reviewProposal?: (taskId: string) => void;
  onDirty: () => void;
  editorFocus: RefObject<HTMLElement | null>;
}) {
  const [confirmation, setConfirmation] = useState<{
    command: Command;
    warnings: string[];
    detail?: string;
  }>();
  const [planningBlocked, setPlanningBlocked] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const [initial] = useState({ plan: current, role });
  const review = editorReview(
    editor,
    initial.plan,
    current,
    initial.role !== role,
    unconfirmedRevision,
  );
  const plan = review ? initial.plan : current;
  const disabled = pending || !!review || !!retryLoad;
  useEffect(() => {
    if (!pending && (error || review)) alert.current?.focus();
  }, [pending, error, review]);
  const availability = editor.kind === 'availability' ? editor : undefined;
  const availabilityDraft = useAvailabilityDraft(plan, availability?.id ?? '', availability, today);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current!;
    const header = document.querySelector<HTMLElement>('.app-header')!;
    const position = () => element.style.setProperty('--header-height', header.offsetHeight + 'px');
    // Native date and time inputs in WebKit emit focus without React's focusin event.
    function rememberFocus({ target }: FocusEvent) {
      if (!(target instanceof HTMLElement)) return;
      editorFocus.current = target;
      // Browser tabbing may leave part of a select or button behind the scroll edge.
      if (target.matches('select:focus-visible, button:focus-visible'))
        (target.closest('label') ?? target).scrollIntoView({ block: 'nearest' });
    }
    element.addEventListener('focus', rememberFocus, true);
    element.show();
    position();
    const observer = new ResizeObserver(position);
    observer.observe(header);
    // React's autofocus runs while the dialog is still hidden.
    element.querySelector<HTMLElement>('input:enabled, select:enabled')?.focus();
    return () => {
      observer.disconnect();
      element.removeEventListener('focus', rememberFocus, true);
      element.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [editorFocus]);
  useEffect(() => {
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        !pending &&
        !event.defaultPrevented &&
        !document.querySelector(':modal')
      )
        close();
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [close, pending]);

  const task = 'id' in editor ? plan.tasks.find((item) => item.id === editor.id) : undefined;
  const person = 'id' in editor ? plan.people.find((item) => item.id === editor.id) : undefined;
  const assignment = task && plan.assignments.find((item) => item.taskId === task.id);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || planningBlocked) return;
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '');
    let command: Command;
    switch (editor.kind) {
      case 'person':
        command = {
          type: 'savePerson',
          ...(person ? { id: person.id } : {}),
          displayName: value('name'),
          role: value('role') as 'project_manager' | 'team_member',
          capacityMinutes: Number(value('capacityHours')) * 60 + Number(value('capacityMinutes')),
        };
        break;
      case 'task':
        command = {
          type: 'saveTask',
          ...(task ? { id: task.id } : {}),
          title: value('title'),
          note: value('note'),
          projectId: value('projectId') || null,
          dependsOn: data.getAll('dependsOn').map(String),
          durationMinutes: Number(value('duration')),
          priority: value('priority') as 'high' | 'medium' | 'low',
          dueAt: value('dueAt') || null,
        };
        break;
      case 'move': {
        if (data.has('schedule')) {
          command = JSON.parse(value('schedule')) as Extract<Command, { type: 'schedule' }>;
          break;
        }
        if (data.has('distribution')) {
          command = { type: 'distribute', taskId: editor.id, ...JSON.parse(value('distribution')) };
          break;
        }
        if (!data.has('person')) return;
        const endAt = data.has('endDate') ? `${value('endDate')}T${value('endTime')}` : undefined;
        command = {
          type: 'move',
          taskId: editor.id,
          personId: value('person'),
          ...(data.has('replaceDistribution') ? { replaceDistribution: true as const } : {}),
          startAt: `${value('date')}T${value('time')}`,
          ...(endAt ? { endAt } : {}),
          isLocked: data.has('locked'),
        };
        break;
      }
      case 'availability':
        if (!availabilityDraft.command) return;
        command = availabilityDraft.command;
        break;
      case 'restore':
        command = { type: 'restore' };
        break;
    }
    if (task) {
      let warnings: string[] = [];
      let detail: string | undefined;
      if (command.type === 'schedule') {
        for (const slot of command.placements) {
          const person = plan.people.find((p) => p.id === slot.personId);
          if (person)
            warnings.push(
              ...(
                previewPlacement(plan, task, person, slot.startAt, 'editor', slot.endAt)
                  ?.warnings ?? []
              ).map((warning) => personLabel(plan.people, person.id) + ': ' + warning),
            );
        }
        if (command.durationMinutes !== task.durationMinutes)
          warnings.push(
            'Der Gesamtaufwand wird auf ' +
              formatTaskDuration(command.durationMinutes) +
              ' geändert.',
          );
        warnings = [...new Set(warnings)];
        detail = command.placements
          .map(
            (slot) =>
              `${personLabel(plan.people, slot.personId)} · ${placementDate(slot.startAt)}, ${slot.startAt.slice(11)} – ${placementDate(slot.endAt)}, ${slot.endAt.slice(11)} Uhr`,
          )
          .join(' · ');
      } else if (
        command.type === 'move' ||
        (command.type === 'saveTask' &&
          assignment &&
          command.durationMinutes !== task.durationMinutes)
      ) {
        const move = command.type === 'move' ? command : assignment!;
        const assignee = plan.people.find((p) => p.id === move.personId);
        if (assignee) {
          const edited = command.type === 'saveTask' ? { ...task, ...command, id: task.id } : task;
          const preview = previewPlacement(
            plan,
            edited,
            assignee,
            move.startAt,
            'editor',
            command.type === 'move' ? command.endAt : undefined,
          );
          if (preview) {
            warnings = preview.warnings;
            const end = preview.endAt;
            const endDate =
              move.startAt.slice(0, 10) === end.slice(0, 10) ? '' : placementDate(end) + ', ';
            const name = personLabel(plan.people, assignee.id);
            detail = `${name} · ${placementDate(move.startAt)}, ${move.startAt.slice(11)} – ${endDate}${end.slice(11)} Uhr`;
          }
        }
      } else if (command.type === 'distribute' && task.dueAt) {
        const { slots } = previewDistribution(plan, task.id, command.startDate, command.shares);
        const end = slots
          .map((slot) => slot.endAt)
          .sort()
          .at(-1);
        if (end && end > task.dueAt) {
          warnings.push(deadlineNote(task.dueAt, end));
          detail = 'Letzter Teiltermin bis ' + placementDate(end) + ', ' + end.slice(11) + ' Uhr';
        }
      }
      if (warnings.length) {
        setConfirmation({ command, warnings, detail });
        return;
      }
    }
    if (await submit(command)) close();
  }
  const field = (label: string, child: ReactNode) => (
    <label>
      {label}
      {child}
    </label>
  );
  const title =
    editor.kind === 'task'
      ? task
        ? 'Aufgabe bearbeiten'
        : 'Neue Aufgabe'
      : editor.kind === 'person'
        ? person
          ? 'Person bearbeiten'
          : 'Person hinzufügen'
        : editor.kind === 'move'
          ? assignment
            ? 'Aufgabe umplanen'
            : 'Aufgabe einplanen'
          : editor.kind === 'restore'
            ? 'Letzten Planstand wiederherstellen'
            : 'Verfügbarkeit bearbeiten';
  return (
    <dialog
      className="editor"
      ref={dialog}
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        if (pending) event.preventDefault();
        else close();
      }}
      aria-labelledby="dialog-title"
    >
      <form onChange={onDirty} onSubmit={(event) => void save(event)}>
        <div className="editor-body">
          <div className="section-heading">
            <h2 id="dialog-title">{title}</h2>
            <button
              type="button"
              className="plain close"
              aria-label="Dialog schließen"
              disabled={pending}
              onClick={close}
            >
              ×
            </button>
          </div>
          {(review || error) && (
            <p ref={alert} tabIndex={-1} className="error editor-error" role="alert">
              {review || error}
              {retryLoad && (
                <button type="button" disabled={pending} onClick={retryLoad}>
                  Plan erneut laden
                </button>
              )}
              {review && (
                <button type="button" onClick={close}>
                  Zum aktuellen Plan
                </button>
              )}
            </p>
          )}
          <fieldset disabled={disabled}>
            {editor.kind === 'task' && (
              <TaskFields plan={plan} task={task} assignment={assignment} />
            )}
            {editor.kind === 'person' && (
              <>
                <InputField
                  label="Name"
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={person?.displayName}
                />
                <div className="person-fields">
                  {field(
                    'Teamrolle',
                    <select name="role" defaultValue={person?.role ?? 'team_member'}>
                      <option
                        value="team_member"
                        disabled={
                          person?.role === 'project_manager' &&
                          !plan.people.some(
                            (p) => p.id !== person.id && p.role === 'project_manager',
                          )
                        }
                      >
                        Teammitglied
                      </option>
                      <option value="project_manager">Projektmanager</option>
                    </select>,
                  )}
                  <CapacityFields capacity={person?.capacityMinutes ?? 480} />
                </div>
              </>
            )}
            {editor.kind === 'move' && task && (
              <>
                <MoveFields
                  memberIds={plan.projects?.find((p) => p.id === task.projectId)?.memberIds}
                  onDirty={onDirty}
                  onPlanningBlocked={setPlanningBlocked}
                  plan={plan}
                  task={task}
                  assignment={assignment}
                  today={today}
                />
                {assignment?.state === 'proposed' && (
                  <button
                    type="button"
                    className="plain restore-link"
                    aria-haspopup="dialog"
                    disabled={!reviewProposal}
                    onClick={() => reviewProposal?.(editor.id)}
                  >
                    Vorschlag prüfen
                  </button>
                )}
                {assignment && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (await submit({ type: 'backlog', taskId: editor.id })) close();
                    }}
                  >
                    Zuweisung aufheben
                  </button>
                )}
              </>
            )}
            {availability && (
              <AvailabilityFields
                draft={availabilityDraft}
                plan={plan}
                personId={availability.id}
                onDirty={onDirty}
                clear={async (date) => {
                  if (await submit({ type: 'clearException', personId: availability.id, date }))
                    close();
                }}
              />
            )}
            {editor.kind === 'restore' && (
              <p>
                Den letzten gespeicherten Planstand wiederherstellen? Die aktuellen Zuweisungen
                werden ersetzt. Aufgaben und Verfügbarkeiten bleiben bestehen.
              </p>
            )}
          </fieldset>
        </div>
        <fieldset className="dialog-actions" disabled={disabled}>
          <button type="button" onClick={close}>
            Abbrechen
          </button>
          <button
            className="primary"
            type="submit"
            disabled={
              planningBlocked ||
              Boolean(
                availability &&
                availabilityDraft.mode === 'exception' &&
                availabilityDraft.dateProblem,
              )
            }
          >
            {pending
              ? 'Wird gespeichert …'
              : editor.kind === 'restore'
                ? 'Wiederherstellen bestätigen'
                : 'Speichern'}
          </button>
        </fieldset>
      </form>
      {confirmation && (
        <Modal
          title="Konflikt bei der Planung"
          close={() => setConfirmation(undefined)}
          pending={pending}
        >
          <strong>{task?.title}</strong>
          {confirmation.detail && <p>{confirmation.detail}</p>}
          <ul className="placement warning conflict-reasons">
            {confirmation.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <div className="dialog-actions">
            <button type="button" onClick={() => setConfirmation(undefined)}>
              Zurück zur Eingabe
            </button>
            <button
              type="button"
              className="primary"
              onClick={async () => {
                setConfirmation(undefined);
                if (await submit(confirmation.command)) close();
              }}
            >
              Trotzdem speichern
            </button>
          </div>
        </Modal>
      )}
    </dialog>
  );
}
