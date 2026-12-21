import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Command, Plan } from '../shared/planning.ts';
import { comparePeople, personLabel } from './format.ts';
import { InputField } from './InputField.tsx';
import { Modal } from './Modal.tsx';
import './projects.css';

type Task = Plan['tasks'][number];
type Project = NonNullable<Plan['projects']>[number];

const names = new Intl.Collator('de', { numeric: true });

function orderedProjects(projects: Plan['projects']) {
  return (projects ?? []).toSorted(
    (a, b) => names.compare(a.name, b.name) || a.id.localeCompare(b.id),
  );
}

type ProjectDraft = {
  id?: string;
  name?: string;
  membership: Map<string, boolean>;
  submitted?: boolean;
  revision: number;
};

function assignedMembers(plan: Plan, project: Project | undefined) {
  if (!project) return new Set<string>();
  const taskIds = new Set(
    plan.tasks.filter((task) => task.projectId === project.id).map((task) => task.id),
  );
  return new Set(
    plan.assignments.filter((item) => taskIds.has(item.taskId)).map((item) => item.personId),
  );
}

export function Projects({
  plan,
  close,
  submit,
  pending,
  error,
}: {
  plan: Plan;
  close: () => void;
  submit: (command: Command) => Promise<unknown>;
  pending: boolean;
  error: string;
}) {
  const [draft, setDraft] = useState<ProjectDraft>();
  const opener = useRef<HTMLButtonElement>(null);
  const create = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const editing = Boolean(draft);
  const stale = draft && plan.revision !== draft.revision;
  const message = stale
    ? 'Der Plan hat sich geändert. Bitte öffne das Projekt erneut und prüfe das Team vor dem Speichern.'
    : draft?.submitted
      ? error
      : '';
  const projects = orderedProjects(plan.projects);
  const project = projects.find((item) => item.id === draft?.id);
  const locked = assignedMembers(plan, project);
  const team = plan.people.toSorted(comparePeople);
  const selected = new Set(project?.memberIds);
  for (const [id, included] of draft?.membership ?? []) {
    if (included) selected.add(id);
    else selected.delete(id);
  }
  for (const id of locked) selected.add(id);

  useLayoutEffect(() => {
    if (editing) form.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
    else (opener.current ?? create.current)?.focus();
  }, [editing]);

  useLayoutEffect(() => {
    if (message && !pending) alert.current?.focus();
  }, [message, pending]);

  function edit(button: HTMLButtonElement, id?: string) {
    opener.current = button;
    setDraft({ id, membership: new Map(), revision: plan.revision });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || pending || stale) return;
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
    if (!name) return;
    setDraft({ ...draft, submitted: true });
    await submit({
      type: 'saveProject',
      ...(draft.id ? { id: draft.id } : {}),
      name,
      memberIds: team.filter((person) => selected.has(person.id)).map((person) => person.id),
    });
  }

  return (
    <Modal
      title={draft ? (draft.id ? 'Projekt bearbeiten' : 'Neues Projekt') : 'Projekte'}
      close={close}
      pending={pending}
      className="projects-dialog"
    >
      <div hidden={editing}>
        <div className="projects-overview-actions">
          <button
            ref={create}
            className="primary"
            type="button"
            disabled={pending}
            onClick={(event) => edit(event.currentTarget)}
          >
            Projekt anlegen
          </button>
        </div>
        {projects.length ? (
          <ul className="projects-list">
            {projects.map((item) => (
              <li key={item.id}>
                <div>
                  <h3>{item.name}</h3>
                  <small>
                    {item.memberIds.length}{' '}
                    {item.memberIds.length === 1 ? 'Teammitglied' : 'Teammitglieder'}
                  </small>
                </div>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Projekt ${item.name} bearbeiten`}
                  onClick={(event) => edit(event.currentTarget, item.id)}
                >
                  Bearbeiten
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="project-empty">Hier sind noch keine Projekte angelegt.</p>
        )}
      </div>
      {draft && (
        <form ref={form} onSubmit={save}>
          <fieldset disabled={pending}>
            <InputField
              label="Projektname"
              name="name"
              required
              maxLength={180}
              value={draft.name ?? project?.name ?? ''}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
            <fieldset className="project-options">
              <legend>Projektteam</legend>
              {team.length ? (
                <div className="project-options-grid">
                  {team.map((person) => (
                    <label className="project-option" key={person.id}>
                      <input
                        type="checkbox"
                        checked={selected.has(person.id)}
                        disabled={locked.has(person.id)}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            membership: new Map(draft.membership).set(
                              person.id,
                              event.target.checked,
                            ),
                          })
                        }
                      />
                      <span>
                        {personLabel(plan.people, person.id)}
                        {locked.has(person.id) && <small>Hat zugewiesene Aufgaben</small>}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="project-empty">In der Firma gibt es noch keine Teammitglieder.</p>
              )}
            </fieldset>
          </fieldset>
          {message && (
            <p className="error project-error" ref={alert} role="alert" tabIndex={-1}>
              {message}
            </p>
          )}
          <div className="dialog-actions">
            <button type="button" disabled={pending} onClick={() => setDraft(undefined)}>
              Abbrechen
            </button>
            <button type="submit" className="primary" disabled={pending || stale}>
              {pending ? 'Wird gespeichert …' : 'Projekt speichern'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// Adding any successor as a predecessor would create a cycle, even through
// tasks hidden elsewhere in the planning UI.
function blockedPredecessors(tasks: Task[], taskId: string | undefined) {
  const found = new Set<string>();
  if (!taskId) return found;
  const byPredecessor = new Map<string, string[]>();
  for (const task of tasks) {
    for (const id of task.dependsOn ?? []) {
      const direct = byPredecessor.get(id) ?? [];
      direct.push(task.id);
      byPredecessor.set(id, direct);
    }
  }
  found.add(taskId);
  for (const id of found) {
    for (const successor of byPredecessor.get(id) ?? []) found.add(successor);
  }
  return found;
}

export function ProjectFields({ plan, task }: { plan: Plan; task?: Task }) {
  const [projectId, setProjectId] = useState(task?.projectId ?? '');
  const [dependsOn, setDependsOn] = useState(task?.dependsOn ?? []);
  const taskId = task?.id;
  const excluded = useMemo(() => blockedPredecessors(plan.tasks, taskId), [plan.tasks, taskId]);
  const projects = orderedProjects(plan.projects);
  const lockedProject = excluded.size > 1 ? task?.projectId : undefined;
  const choice = lockedProject ?? projectId;
  const selectedProjectId = projects.some((project) => project.id === choice) ? choice : '';
  const hint = useId();
  const candidates = selectedProjectId
    ? plan.tasks
        .filter((other) => other.projectId === selectedProjectId && !excluded.has(other.id))
        .toSorted((a, b) => names.compare(a.title, b.title) || a.id.localeCompare(b.id))
    : [];
  return (
    <div className="project-task-fields">
      <label>
        Projekt
        <select
          name="projectId"
          value={selectedProjectId}
          aria-describedby={lockedProject ? hint : undefined}
          onChange={(event) => {
            setProjectId(event.target.value);
            setDependsOn([]);
          }}
        >
          <option value="" disabled={Boolean(lockedProject)}>
            Ohne Projekt
          </option>
          {projects.map((project) => (
            <option
              key={project.id}
              value={project.id}
              disabled={Boolean(lockedProject && project.id !== lockedProject)}
            >
              {project.name}
            </option>
          ))}
        </select>
      </label>
      {lockedProject && (
        <p id={hint} className="project-empty">
          Andere Aufgaben bauen auf dieser Aufgabe auf. Entferne zuerst deren Abhängigkeit, um das
          Projekt zu wechseln.
        </p>
      )}
      {selectedProjectId && (
        <fieldset className="project-options">
          <legend>Vorgängeraufgaben (optional)</legend>
          {candidates.length ? (
            <div className="project-options-grid">
              {candidates.map((candidate) => (
                <label key={candidate.id} className="project-option">
                  <input
                    type="checkbox"
                    name="dependsOn"
                    value={candidate.id}
                    checked={dependsOn.includes(candidate.id)}
                    onChange={(event) =>
                      setDependsOn(
                        event.target.checked
                          ? [...dependsOn, candidate.id]
                          : dependsOn.filter((id) => id !== candidate.id),
                      )
                    }
                  />
                  <span>{candidate.title}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="project-empty">
              Für dieses Projekt sind keine Vorgängeraufgaben verfügbar.
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
