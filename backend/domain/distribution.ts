import { projectWindow } from './projects.ts';
import { personLabel } from '../../shared/personLabel.ts';
import {
  date,
  distributionShares,
  type Assignment,
  type DistributionShare,
  type Plan,
  type Slot,
} from '../../shared/planning.ts';
import { addMinutes, freeWorkdaySlots, minutesBetween } from './planner.ts';

type DistributionSlot = Slot & { sharePercent: number };
type DistributionPreview = { slots: DistributionSlot[]; error?: string };

// A percentage belongs to a person's entire share, even across several days.
export function segmentMoveIssue(siblings: Assignment[], existing: Assignment, target: Slot) {
  if (
    target.personId !== existing.personId &&
    siblings.some(
      (item) => item.personId === existing.personId || item.personId === target.personId,
    )
  )
    return 'Die Person hat weitere Teiltermine. Bitte die Anteile unter „Auf Arbeitstage verteilen“ ändern.';
  if (
    siblings.some(
      (item) =>
        item.personId === target.personId &&
        target.startAt < item.endAt &&
        target.endAt > item.startAt,
    )
  )
    return 'Zwei Teiltermine dieser Aufgabe dürfen sich bei derselben Person nicht überschneiden.';
}

function apportionedMinutes(duration: number, shares: DistributionShare[]) {
  const entries = shares.map((share) => {
    const numerator = duration * share.percent;
    return { ...share, minutes: Math.floor(numerator / 100), remainder: numerator % 100 };
  });
  let unassigned = duration - entries.reduce((sum, entry) => sum + entry.minutes, 0);
  // Give leftover minutes to the largest remainders. IDs break rounding ties
  // independently of the order in which the user selected people.
  entries.sort((a, b) => b.remainder - a.remainder || a.personId.localeCompare(b.personId));
  for (const entry of entries) {
    if (!unassigned) break;
    entry.minutes++;
    unassigned--;
  }
  return entries;
}

function* workingDates(plan: Plan, startDate: string) {
  if (!plan.rules.length) {
    yield* plan.exceptions
      .filter((entry) => entry.date >= startDate && entry.startTime !== null)
      .map((entry) => entry.date)
      .sort();
    return;
  }
  for (let day = startDate; ; day = addMinutes(`${day}T00:00`, 1440).slice(0, 10)) {
    yield day;
    if (day === '9999-12-31') return;
  }
}

export function previewDistribution(
  plan: Plan,
  taskId: string,
  startDate: string,
  shares: DistributionShare[],
): DistributionPreview {
  const task = plan.tasks.find((item) => item.id === taskId);
  if (!task || task.status === 'in_progress' || task.status === 'done')
    return { slots: [], error: 'Diese Aufgabe kann nicht verteilt werden.' };
  if (!date.safeParse(startDate).success)
    return { slots: [], error: 'Bitte ein gültiges Startdatum eingeben.' };
  if (!distributionShares.safeParse(shares).success)
    return {
      slots: [],
      error: 'Bitte je Person einen ganzzahligen Anteil vergeben, insgesamt 100 %.',
    };
  const entries = apportionedMinutes(task.durationMinutes, shares);
  if (entries.some((entry) => !entry.minutes))
    return { slots: [], error: 'Jede beteiligte Person benötigt mindestens eine Minute.' };

  const people = new Map(plan.people.map((person) => [person.id, person]));
  if (entries.some((entry) => !people.has(entry.personId)))
    return { slots: [], error: 'Bitte nur Mitglieder dieses Teams auswählen.' };

  const bounds = projectWindow(plan, task, true);
  if (bounds.issue) return { slots: [], error: bounds.issue };
  if (bounds.memberIds && entries.some((e) => !bounds.memberIds!.includes(e.personId)))
    return { slots: [], error: 'Bitte nur Mitglieder des Projekts auswählen.' };
  const firstDay =
    bounds.earliestStart && bounds.earliestStart.slice(0, 10) > startDate
      ? bounds.earliestStart.slice(0, 10)
      : startDate;
  const slots: DistributionSlot[] = [];
  for (const { personId, percent, minutes } of entries) {
    const person = people.get(personId)!;
    const calendar = {
      ...plan,
      rules: plan.rules.filter((rule) => rule.personId === personId),
      exceptions: plan.exceptions.filter((entry) => entry.personId === personId),
    };
    const bookings = plan.assignments
      .filter((item) => item.personId === personId && item.taskId !== taskId)
      .sort((a, b) => a.startAt.localeCompare(b.startAt));
    let remaining = minutes;
    let next = 0;
    let active: Plan['assignments'] = [];
    for (const day of workingDates(calendar, firstDay)) {
      if (bounds.latestEnd && day + 'T00:00' >= bounds.latestEnd) break;
      const start = `${day}T00:00`;
      const lastMinute = `${day}T23:59`;
      active = active.filter((item) => item.endAt > start);
      while (next < bookings.length && bookings[next]!.startAt <= lastMinute) {
        const booking = bookings[next++]!;
        if (booking.endAt > start) active.push(booking);
      }
      for (const slot of freeWorkdaySlots(calendar, person, day, active, remaining, bounds)) {
        slots.push({ ...slot, sharePercent: percent });
        remaining -= minutesBetween(slot.startAt, slot.endAt);
      }
      if (!remaining) break;
    }
    if (remaining)
      return {
        slots: [],
        error: bounds.latestEnd
          ? `Vor Beginn von „${bounds.successorTitle}“ ist zu wenig Arbeitszeit frei.`
          : `Für ${personLabel(plan.people, personId)} ist ab dem gewählten Datum zu wenig Arbeitszeit frei.`,
      };
  }
  slots.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.personId.localeCompare(b.personId));
  return { slots };
}
