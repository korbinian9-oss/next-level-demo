import type { MouseEvent } from 'react';
import { evaluateConflictsAndWorkload, taskConflicts } from '../backend/domain/planner.ts';
import type { Plan } from '../shared/planning.ts';
import { compareTasks, workflowStatus } from './format.ts';

export function backlogTasks(plan: Plan) {
  const assigned = new Set(plan.assignments.map((entry) => entry.taskId));
  return plan.tasks
    .filter((task) => task.status !== 'done' && !assigned.has(task.id))
    .sort(compareTasks);
}

export const unassigned = 'unassigned';
export type TaskFilters = {
  title: string;
  person: string;
  priority: string;
  status: string;
  conflictDates?: string[];
  project?: string;
  planning?: string;
};
export const emptyTaskFilters: TaskFilters = { title: '', person: '', priority: '', status: '' };

export function conflictsForTasks(plan: Plan, dates?: string[]) {
  return dates
    ? evaluateConflictsAndWorkload(plan, dates[0]!, dates.length).conflicts
    : taskConflicts(plan);
}

// A tap should reveal the results without opening the on-screen keyboard.
export function shouldFocusSearch({ detail, nativeEvent }: MouseEvent) {
  if (detail === 0) return true;
  return (
    !window.matchMedia('(pointer: coarse)').matches &&
    !('pointerType' in nativeEvent && nativeEvent.pointerType === 'touch')
  );
}

export function matchesSearch(text: string, search: string) {
  return text
    .normalize()
    .toLocaleLowerCase('de-DE')
    .includes(search.trim().normalize().toLocaleLowerCase('de-DE'));
}

export function matchesTask(
  task: Plan['tasks'][number],
  assignees: string[],
  filters: TaskFilters,
) {
  return {
    title: matchesSearch(task.title, filters.title),
    person:
      !filters.person ||
      (filters.person === unassigned ? !assignees.length : assignees.includes(filters.person)),
    project: !filters.project || (task.projectId ?? unassigned) === filters.project,
    planning:
      !filters.planning ||
      filters.planning ===
        (!assignees.length ? 'unassigned' : task.status === 'proposed' ? 'proposed' : 'confirmed'),
    priority: !filters.priority || task.priority === filters.priority,
    status: !filters.status || workflowStatus(task) === filters.status,
  };
}

// Reveal a task without losing the matching parts of the user's search.
export function filtersForTask(plan: Plan, id: string, filters: TaskFilters) {
  const task = plan.tasks.find((item) => item.id === id);
  if (!task) return filters;
  const assignee = plan.assignments.filter((entry) => entry.taskId === id).map((a) => a.personId);
  const matches = matchesTask(task, assignee, filters);
  return {
    conflictDates:
      filters.conflictDates && conflictsForTasks(plan, filters.conflictDates)[id]
        ? filters.conflictDates
        : undefined,
    title: matches.title ? filters.title : '',
    person: matches.person ? filters.person : '',
    project: matches.project ? filters.project : '',
    planning: matches.planning ? filters.planning : '',
    priority: matches.priority ? filters.priority : '',
    status: matches.status ? filters.status : '',
  };
}
