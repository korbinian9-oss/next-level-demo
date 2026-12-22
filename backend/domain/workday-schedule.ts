import { moment, type Assignment, type Plan } from '../../shared/planning.ts';
import { projectIssue, projectWindow } from './projects.ts';
import { addMinutes, freeWorkdaySlots, minutesBetween } from './planner.ts';

export type DayAllocation = {
  personId: string;
  sharePercent: number;
  minutes: number;
  startAt: string;
  firstDayMinutes?: number;
  fixedStart?: boolean;
};

// A chosen daily quota may deliberately overbook that day. Unallocated effort
// always uses free working time, leaving nights and non-working days untouched.
export function previewWorkdaySchedule(
  plan: Plan,
  taskId: string,
  allocations: DayAllocation[],
  retained: Assignment[] = [],
) {
  const slots: { personId: string; startAt: string; endAt: string; sharePercent: number }[] = [];
  const fail = (error: string) => ({ slots: [], error });
  const task = plan.tasks.find((t) => t.id === taskId);
  if (!task || task.status === 'in_progress' || task.status === 'done')
    return fail('Diese Aufgabe kann nicht neu eingeplant werden.');
  const bounds = projectWindow(
    plan,
    task,
    !plan.assignments.some((a) => a.taskId === taskId && a.state === 'proposed'),
  );
  if (bounds.issue) return fail(bounds.issue);
  if (new Set(allocations.map((a) => a.personId)).size !== allocations.length)
    return fail('Bitte jede Person nur einmal auswählen.');
  for (const allocation of allocations) {
    const { personId, minutes, startAt, firstDayMinutes, sharePercent, fixedStart } = allocation;
    const person = plan.people.find((p) => p.id === personId);
    if (!person || (bounds.memberIds && !bounds.memberIds.includes(personId)))
      return fail('Die ausgewählte Person gehört nicht zum Team der Aufgabe.');
    if (
      !moment.safeParse(startAt).success ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      (firstDayMinutes !== undefined &&
        (!Number.isInteger(firstDayMinutes) || firstDayMinutes < 0 || firstDayMinutes > minutes))
    )
      return fail('Bitte ein gültiges Tagespensum und eine gültige Startzeit wählen.');
    const firstDate = startAt.slice(0, 10);
    const bookings = plan.assignments.filter((a) => a.taskId !== taskId).concat(retained);
    const earliestStart =
      bounds.earliestStart && bounds.earliestStart > startAt ? bounds.earliestStart : startAt;
    let remaining = minutes;
    let day = firstDate;
    for (let index = 0; index < 366; index++) {
      if (bounds.latestEnd && day + 'T00:00' >= bounds.latestEnd) break;
      const quota = index === 0 ? firstDayMinutes : undefined;
      if (quota !== 0) {
        const free = freeWorkdaySlots(plan, person, day, bookings, quota ?? remaining, {
          ...bounds,
          earliestStart,
        });
        let chosen = free;
        if (quota !== undefined) {
          const endAt = addMinutes(startAt, quota);
          const issue = projectIssue(plan, taskId, { personId, startAt, endAt });
          if (issue) return fail(issue);
          const dayEnd =
            firstDate === '9999-12-31'
              ? firstDate + 'T23:59'
              : addMinutes(firstDate + 'T00:00', 1440);
          if (!moment.safeParse(endAt).success || endAt > dayEnd)
            return fail(
              'Das Tagespensum reicht über diesen Tag hinaus. Bitte „Mehrtägig“ wählen oder das Tagespensum verringern.',
            );
          if (
            fixedStart ||
            free.reduce((n, s) => n + minutesBetween(s.startAt, s.endAt), 0) < quota
          )
            chosen = [{ personId, startAt, endAt }];
        }
        for (const slot of chosen) {
          slots.push({ ...slot, sharePercent });
          remaining -= minutesBetween(slot.startAt, slot.endAt);
        }
      }
      if (!remaining) break;
      if (day === '9999-12-31') break;
      day = addMinutes(day + 'T00:00', 1440).slice(0, 10);
    }
    if (remaining)
      return fail(
        bounds.latestEnd
          ? `Vor Beginn von „${bounds.successorTitle}“ ist zu wenig Arbeitszeit frei.`
          : `Für ${person.displayName} ist innerhalb eines Jahres ab dem gewählten Tag zu wenig Arbeitszeit frei.`,
      );
    if (slots.length + retained.length > 1000)
      return fail(
        'Die Planung benötigt zu viele einzelne Termine. Bitte einen anderen Zeitraum wählen.',
      );
  }
  slots.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.personId.localeCompare(b.personId));
  return { slots, error: undefined };
}
