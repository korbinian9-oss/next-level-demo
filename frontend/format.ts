import type { Person } from '../shared/directory.ts';
import type { Plan } from '../shared/planning.ts';

const names = new Intl.Collator('de', { numeric: true });

export function comparePeople(a: Person, b: Person) {
  return (
    // Keep team members together before project managers.
    Number(a.role === 'project_manager') - Number(b.role === 'project_manager') ||
    names.compare(a.displayName, b.displayName) ||
    a.id.localeCompare(b.id)
  );
}

export { personLabel } from '../shared/personLabel.ts';

type Task = Plan['tasks'][number];
const priorityOrder = { high: 0, medium: 1, low: 2 };

export function compareTasks(a: Task, b: Task) {
  return (
    Number(a.status === 'done') - Number(b.status === 'done') ||
    priorityOrder[a.priority] - priorityOrder[b.priority] ||
    Number(!a.dueAt) - Number(!b.dueAt) ||
    (a.dueAt ?? '').localeCompare(b.dueAt ?? '') ||
    names.compare(a.title, b.title) ||
    a.id.localeCompare(b.id)
  );
}

export const statusLabel = {
  open: 'Offen',
  in_progress: 'In Arbeit',
  done: 'Erledigt',
};
export const workflowStatus = (task: Task) =>
  task.status === 'in_progress' || task.status === 'done' ? task.status : 'open';
export const planningLabel = {
  confirmed: 'Eingeplant',
  proposed: 'Entwurf',
  unassigned: 'Nicht eingeplant',
};
export const priorityLabel = { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' };

const periodFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatPeriod(dates: string[]) {
  const start = dates[0]!;
  const end = dates.at(-1)!;
  return start.slice(0, 4) === end.slice(0, 4)
    ? periodFormat.formatRange(new Date(start + 'T00:00Z'), new Date(end + 'T00:00Z'))
    : [start, end].map((value) => value.split('-').reverse().join('.')).join(' – ');
}

export const weekdayFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  timeZone: 'UTC',
});
const dayFormatter = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});
export const dateLabel = (date: string) => dayFormatter.format(new Date(`${date}T12:00Z`));

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');
