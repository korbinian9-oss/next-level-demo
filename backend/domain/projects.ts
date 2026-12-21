import type { Assignment, Plan, Slot } from '../../shared/planning.ts';

type Task = Plan['tasks'][number];
type ProjectWindow = {
  memberIds?: string[];
  earliestStart?: string;
  latestEnd?: string;
  issue?: string;
  predecessorTitle?: string;
  successorTitle?: string;
};

// Visit each task's prerequisites first, preserving the caller's priority order
// for tasks that can be considered independently.
export function dependencyOrder(tasks: Task[]): Task[] | undefined {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: Task[] = [];
  for (const root of tasks) {
    const pending = [root.id];
    while (pending.length) {
      const id = pending.pop()!;
      if (visited.has(id)) continue;
      const task = byId.get(id)!;
      if (visiting.delete(id)) {
        visited.add(id);
        ordered.push(task);
        continue;
      }
      visiting.add(id);
      pending.push(id);
      for (const predecessor of (task.dependsOn ?? []).toReversed()) {
        if (visiting.has(predecessor)) return;
        if (byId.has(predecessor) && !visited.has(predecessor)) pending.push(predecessor);
      }
    }
  }
  return ordered;
}

export function projectDefinitionIssue(plan: Plan): string | undefined {
  const projects = new Map((plan.projects ?? []).map((project) => [project.id, project]));
  const people = new Map(plan.people.map((person) => [person.id, person]));
  const tasks = new Map(plan.tasks.map((task) => [task.id, task]));
  for (const project of projects.values()) {
    if (new Set(project.memberIds).size !== project.memberIds.length)
      return 'Ein Projektmitglied wurde mehrfach ausgewählt.';
    if (project.memberIds.some((id) => !people.has(id)))
      return 'Zum Projektteam dürfen nur Personen des Kunden gehören.';
  }
  for (const task of tasks.values()) {
    if (task.projectId && !projects.has(task.projectId)) return 'Das Projekt fehlt im Kundenplan.';
    const predecessors = task.dependsOn ?? [];
    if (new Set(predecessors).size !== predecessors.length)
      return 'Eine Vorgängeraufgabe wurde mehrfach ausgewählt.';
    if (predecessors.some((id) => !task.projectId || tasks.get(id)?.projectId !== task.projectId))
      return 'Vorgängeraufgaben müssen zum selben Projekt gehören.';
  }
  if (!dependencyOrder(plan.tasks)) return 'Die Aufgabenabhängigkeiten bilden einen Kreis.';
}

export function projectStatusIssue(plan: Plan, taskId: string): string | undefined {
  const task = plan.tasks.find((task) => task.id === taskId);
  for (const id of task?.dependsOn ?? []) {
    const predecessor = plan.tasks.find((task) => task.id === id);
    if (!predecessor) return 'Eine Vorgängeraufgabe fehlt.';
    if (predecessor.status !== 'done')
      return `Vorgängeraufgabe „${predecessor.title}“ muss zuerst abgeschlossen werden.`;
  }
}

export function projectWindow(plan: Plan, task: Task, confirmed = false): ProjectWindow {
  if (!task.projectId) return {};
  const project = plan.projects?.find((project) => project.id === task.projectId);
  if (!project) return { issue: 'Das Projekt fehlt im Kundenplan.' };
  const bounds: ProjectWindow = { memberIds: project.memberIds };
  for (const id of task.dependsOn ?? []) {
    const predecessor = plan.tasks.find((task) => task.id === id);
    if (!predecessor || predecessor.projectId !== task.projectId)
      return { ...bounds, issue: 'Eine Vorgängeraufgabe aus demselben Projekt fehlt.' };
    const bookings = plan.assignments.filter((item) => item.taskId === id);
    if (!bookings.length || (confirmed && bookings.some((item) => item.state !== 'confirmed'))) {
      return {
        ...bounds,
        issue: confirmed
          ? `Für die Vorgängeraufgabe „${predecessor.title}“ fehlt ein bestätigter Termin.`
          : `Für die Vorgängeraufgabe „${predecessor.title}“ fehlt ein Termin.`,
      };
    }
    for (const item of bookings) {
      if (!bounds.earliestStart || item.endAt > bounds.earliestStart) {
        bounds.earliestStart = item.endAt;
        bounds.predecessorTitle = predecessor.title;
      }
    }
  }
  const successors = new Map(
    plan.tasks
      .filter((other) => other.dependsOn?.includes(task.id))
      .map((other) => [other.id, other.title]),
  );
  for (const item of plan.assignments) {
    const title = successors.get(item.taskId);
    if (title && (!bounds.latestEnd || item.startAt < bounds.latestEnd)) {
      bounds.latestEnd = item.startAt;
      bounds.successorTitle = title;
    }
  }
  return bounds;
}

// A slot replaces or adds an assignment for the selected task. The bounds
// include the last segment of each predecessor and the first of each successor.
export function projectIssue(plan: Plan, taskId: string, slot: Slot): string | undefined {
  const task = plan.tasks.find((task) => task.id === taskId);
  if (!task?.projectId) return;
  const confirmed = !plan.assignments.some(
    (item) => item.taskId === taskId && item.state === 'proposed',
  );
  return slotIssue(plan, task, slot, confirmed);
}

function slotIssue(plan: Plan, task: Task, slot: Slot, confirmed: boolean) {
  const bounds = projectWindow(plan, task, confirmed);
  if (bounds.issue) return bounds.issue;
  if (
    !bounds.memberIds?.includes(slot.personId) ||
    !plan.people.some((person) => person.id === slot.personId)
  )
    return 'Die ausgewählte Person gehört nicht zum Projektteam.';
  if (bounds.earliestStart && slot.startAt < bounds.earliestStart)
    return `Die Aufgabe darf erst nach „${bounds.predecessorTitle}“ beginnen.`;
  if (bounds.latestEnd && slot.endAt > bounds.latestEnd)
    return `Die Aufgabe muss vor Beginn von „${bounds.successorTitle}“ enden.`;
}

export function projectPlanIssue(plan: Plan): string | undefined {
  const work = new Map(plan.tasks.filter((task) => task.projectId).map((task) => [task.id, task]));
  if (!work.size) return;
  for (const item of plan.assignments) {
    const task = work.get(item.taskId);
    if (!task) continue;
    const issue = slotIssue(plan, task, item, item.state === 'confirmed');
    if (issue) return issue;
  }
}

// A fixed draft keeps the draft appointments it depends on when generating again.
export function retainedAssignments(plan: Plan): Assignment[] {
  const reserved = new Set(
    plan.assignments
      .filter((item) => item.state === 'confirmed' || item.isLocked)
      .map((a) => a.taskId),
  );
  const tasks = new Map(plan.tasks.map((task) => [task.id, task]));
  for (const id of reserved) {
    for (const predecessor of tasks.get(id)?.dependsOn ?? []) reserved.add(predecessor);
  }
  return plan.assignments.filter((item) => reserved.has(item.taskId));
}
