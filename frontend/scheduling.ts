import {
  availableWindow,
  berlinNow,
  freeWorkdaySlots,
  inspectWorkday,
  minutesBetween,
} from '../backend/domain/planner.ts';
import { projectWindow } from '../backend/domain/projects.ts';
import type { Plan } from '../shared/planning.ts';

export type ShareInput = { personId: string; percent: string };
export function equalShares(shares: ShareInput[]) {
  const base = Math.floor(100 / shares.length);
  return shares.map((share, index) => ({
    ...share,
    percent: String(base + Number(index < 100 % shares.length)),
  }));
}
export function balanceShares(shares: ShareInput[], edited: number) {
  const values = shares.map((s) => Number(s.percent));
  if (values.some((n) => !Number.isInteger(n) || n < 1 || n > 100)) return shares;
  let delta = 100 - values.reduce((n, value) => n + value, 0);
  for (let i = values.length - 1; i >= 0 && delta; i--) {
    if (i === edited) continue;
    const change = Math.max(1 - values[i]!, Math.min(100 - values[i]!, delta));
    values[i]! += change;
    delta -= change;
  }
  return shares.map((s, i) => ({ ...s, percent: String(values[i]!) }));
}
export function firstFreeStart(plan: Plan, taskId: string, personId: string, date: string) {
  const task = plan.tasks.find((t) => t.id === taskId);
  const person = plan.people.find((p) => p.id === personId);
  if (!task || !person) return;
  const now = berlinNow(new Date());
  const bounds = projectWindow(
    plan,
    task,
    !plan.assignments.some((a) => a.taskId === taskId && a.state === 'proposed'),
  );
  const earliest = date === now.slice(0, 10) ? now : date + 'T00:00';
  const earliestStart =
    bounds.earliestStart && bounds.earliestStart > earliest ? bounds.earliestStart : earliest;
  return freeWorkdaySlots(
    plan,
    person,
    date,
    plan.assignments.filter((a) => a.taskId !== taskId),
    1,
    { ...bounds, earliestStart },
  )[0]?.startAt;
}
export function dayCapacity(
  plan: Plan,
  taskId: string,
  personId: string,
  date: string,
  startAt?: string,
) {
  const person = plan.people.find((p) => p.id === personId);
  if (!person) return 0;
  const base = { ...plan, assignments: plan.assignments.filter((a) => a.taskId !== taskId) };
  const day = inspectWorkday(base, person, date);
  const capacity = Math.max(0, day.availableMinutes - day.plannedMinutes);
  if (!startAt) return capacity;
  const task = plan.tasks.find((t) => t.id === taskId);
  const bounds = task ? projectWindow(plan, task, true) : {};
  const earliestStart =
    bounds.earliestStart && bounds.earliestStart > startAt ? bounds.earliestStart : startAt;
  return freeWorkdaySlots(base, person, date, base.assignments, capacity, {
    ...bounds,
    earliestStart,
  }).reduce((n, slot) => n + minutesBetween(slot.startAt, slot.endAt), 0);
}
export function dayStart(plan: Plan, personId: string, date: string) {
  return date + 'T' + (availableWindow(plan, personId, date)?.startTime ?? '09:00');
}
