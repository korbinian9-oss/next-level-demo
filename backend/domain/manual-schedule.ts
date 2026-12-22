import { distributionShares, type Command, type Plan } from '../../shared/planning.ts';
import { apportionedMinutes } from './distribution.ts';
import { minutesBetween } from './planner.ts';

type Schedule = Extract<Command, { type: 'schedule' }>;

// Manual intervals may deliberately include nights or capacity conflicts. Their
// people, shares and total effort must still describe one complete task.
export function manualScheduleIssue(plan: Plan, command: Schedule): string | undefined {
  const people = new Set(plan.people.map((person) => person.id));
  const groups = new Map<string, Schedule['placements']>();
  for (const slot of command.placements) {
    if (!people.has(slot.personId)) return 'Die Person fehlt im Kundenplan.';
    if (slot.endAt <= slot.startAt) return 'Das Ende muss nach dem Beginn liegen.';
    const group = groups.get(slot.personId) ?? [];
    group.push(slot);
    groups.set(slot.personId, group);
  }
  const shares = [...groups].map(([personId, slots]) => ({
    personId,
    percent: slots[0]!.sharePercent,
  }));
  if (!distributionShares.safeParse(shares).success)
    return 'Die Arbeitsanteile müssen zusammen 100 % ergeben.';
  const expected = new Map(
    apportionedMinutes(command.durationMinutes, shares).map(({ personId, minutes }) => [
      personId,
      minutes,
    ]),
  );
  for (const [personId, slots] of groups) {
    const ordered = slots.toSorted((a, b) => a.startAt.localeCompare(b.startAt));
    if (
      ordered.some(
        (slot, index) =>
          slot.sharePercent !== ordered[0]!.sharePercent ||
          (index > 0 && slot.startAt < ordered[index - 1]!.endAt),
      )
    )
      return 'Teiltermine derselben Person dürfen sich nicht überschneiden und brauchen denselben Anteil.';
    const minutes = slots.reduce(
      (total, slot) => total + minutesBetween(slot.startAt, slot.endAt),
      0,
    );
    if (!minutes || minutes !== expected.get(personId))
      return 'Die Terminzeiten passen nicht zum Aufwand und zu den Arbeitsanteilen.';
  }
}
