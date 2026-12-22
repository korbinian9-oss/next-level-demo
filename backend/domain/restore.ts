import type { Plan } from '../../shared/planning.ts';
import { minutesBetween, scheduledEnd } from './planner.ts';
import { projectPlanIssue } from './projects.ts';

// Use current roles and task lengths unless the move being undone changed a task's duration.
export function previewRestore(plan: Plan, previous: Plan) {
  const people = new Map(plan.people.map((person) => [person.id, person]));
  const tasks = new Map(plan.tasks.map((task) => [task.id, task]));
  const previousTasks = new Map(previous.tasks.map((task) => [task.id, task]));
  const retained = new Set(
    plan.tasks
      .filter((task) => task.status === 'in_progress' || task.status === 'done')
      .map((task) => task.id),
  );
  const undoId = previous.undoDurationTaskId;
  const durationTask =
    undoId && tasks.has(undoId) && !retained.has(undoId) ? previousTasks.get(undoId) : undefined;
  const assignments = plan.assignments.filter((item) => retained.has(item.taskId));
  for (const item of previous.assignments) {
    if (retained.has(item.taskId)) continue;
    const task = tasks.get(item.taskId);
    const person = people.get(item.personId);
    if (!task || !person)
      return {
        issue: 'Eine Person oder Aufgabe aus dem letzten Planstand fehlt im aktuellen Plan.',
      };
    const duration =
      durationTask?.id === task.id ? durationTask.durationMinutes : task.durationMinutes;
    const snapshotDuration = previousTasks.get(task.id)?.durationMinutes;
    if (item.sharePercent !== undefined && snapshotDuration !== duration)
      return {
        issue: `Die Dauer von „${task.title}“ hat sich seit der Verteilung geändert. Stelle die vorherige Dauer wieder her, um den Plan zurückzunehmen.`,
      };
    // Keep the stored interval when the task still has the same duration as in the snapshot.
    const endAt = scheduledEnd(
      item.startAt,
      snapshotDuration === duration ? minutesBetween(item.startAt, item.endAt) : duration,
    );
    if (!endAt)
      return {
        issue: `Für „${task.title}“ liegt das Ende des Zeitraums außerhalb des gültigen Kalenders oder die Dauer ist ungültig. Prüfe die Dauer der Aufgabe.`,
      };
    assignments.push({ ...item, endAt, alternative: null, alternativeSlots: undefined });
  }
  const issue = projectPlanIssue({ ...plan, assignments });
  if (issue) return { issue };
  return { assignments, durationTask };
}

// Keep an incompatible snapshot. A role or duration correction may make it usable again.
export function withRestoreStatus(plan: Plan, previous: Plan | null): Plan {
  const result = previous && previewRestore(plan, previous);
  const current = { ...plan, canRestore: !!result?.assignments };
  if (result?.issue) current.restoreIssue = result.issue;
  else delete current.restoreIssue;
  return current;
}
