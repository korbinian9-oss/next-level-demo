import type { Assignment, Plan, Slot } from '../../shared/planning.ts';
import { hours } from '../../shared/hours.ts';
import { addMinutes, availableWindow, freeWorkdaySlots, minutesBetween } from './planner.ts';
import { dependencyOrder, projectWindow, retainedAssignments } from './projects.ts';

type Task = Plan['tasks'][number];
const rank = { high: 0, medium: 1, low: 2 };
const min = (a: string, b: string) => (a < b ? a : b);
const max = (a: string, b: string) => (a > b ? a : b);
const endOf = (slots: Slot[]) => slots.at(-1)!.endAt;
const duration = (slot: Slot) => minutesBetween(slot.startAt, slot.endAt);
const stamp = (value: string) =>
  value.slice(0, 10).split('-').reverse().join('.') + ' ' + value.slice(11);
export function completionNote(dueAt: string | null, endAt: string) {
  return dueAt
    ? `${hours(Math.abs(minutesBetween(endAt, dueAt)))} ${endAt <= dueAt ? 'Puffer zur Fälligkeit' : 'nach der Fälligkeit'}.`
    : 'Keine Fälligkeit hinterlegt.';
}
export function alternativeConsequence(currentEnd: string, slots: Slot[], dueAt: string | null) {
  const end = slots.reduce((last, slot) => max(last, slot.endAt), slots[0]!.endAt);
  const delta = minutesBetween(currentEnd, end);
  return `Fertig am ${stamp(end)}; ${delta === 0 ? 'gleiche Fertigstellung' : hours(Math.abs(delta)) + (delta > 0 ? ' später fertig' : ' früher fertig')}. ${completionNote(dueAt, end)}`;
}

function remainingCapacity(person: Plan['people'][number], day: string, reserved: Assignment[]) {
  const start = day + 'T00:00',
    end = addMinutes(start, 1440);
  const busy = reserved
    .filter((a) => a.personId === person.id && a.startAt < end && a.endAt > start)
    .reduce((n, a) => n + minutesBetween(max(a.startAt, start), min(a.endAt, end)), 0);
  return Math.max(0, person.capacityMinutes - busy);
}

// One owner, no nights, no partial result. Prefer a single block whenever it fits.
function placement(
  plan: Plan,
  person: Plan['people'][number],
  days: string[],
  reserved: Assignment[],
  task: Task,
  earliest: string,
  latest: string,
) {
  const budget = new Map(days.map((day) => [day, remainingCapacity(person, day, reserved)]));
  const gaps = days.flatMap((day) =>
    freeWorkdaySlots(plan, { ...person, capacityMinutes: 1440 }, day, reserved, Infinity, {
      earliestStart: earliest,
      latestEnd: latest,
    }),
  );
  const whole = gaps.find(
    (slot) =>
      duration(slot) >= task.durationMinutes &&
      budget.get(slot.startAt.slice(0, 10))! >= task.durationMinutes,
  );
  if (whole) return [{ ...whole, endAt: addMinutes(whole.startAt, task.durationMinutes) }];
  let left = task.durationMinutes;
  const slots: Slot[] = [];
  for (const gap of gaps) {
    const day = gap.startAt.slice(0, 10);
    const take = Math.min(left, duration(gap), budget.get(day)!);
    if (take < Math.min(30, left)) continue;
    slots.push({ ...gap, endAt: addMinutes(gap.startAt, take) });
    budget.set(day, budget.get(day)! - take);
    left -= take;
    if (!left) return slots;
  }
  return [];
}

export function buildProposal(plan: Plan, startDate: string, now: string) {
  const days = Array.from({ length: 7 }, (_, n) =>
    addMinutes(startDate + 'T00:00', n * 1440).slice(0, 10),
  );
  const horizon = addMinutes(startDate + 'T00:00', 7 * 1440);
  const earliest = max(now, startDate + 'T00:00');
  const reserved = retainedAssignments(plan).toSorted(
    (a, b) =>
      a.startAt.localeCompare(b.startAt) ||
      a.personId.localeCompare(b.personId) ||
      a.taskId.localeCompare(b.taskId),
  );
  const reservedIds = new Set(reserved.map((a) => a.taskId));
  const tasks = plan.tasks
    .filter((t) => !reservedIds.has(t.id) && !['done', 'in_progress'].includes(t.status))
    .map((t) => ({ ...t, dependsOn: t.dependsOn?.toSorted() }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const topological = dependencyOrder(tasks);
  if (!topological)
    return {
      assignments: [],
      unplanned: tasks.map((t) => ({
        taskId: t.id,
        reason: 'Die Aufgabenabhängigkeiten bilden einen Kreis.',
      })),
    };
  const latestFinish = new Map<string, string>(),
    latestStart = new Map<string, string>();
  const membersFor = (task: Task) =>
    plan.people
      .filter(
        (p) =>
          !task.projectId ||
          plan.projects?.find((project) => project.id === task.projectId)?.memberIds.includes(p.id),
      )
      .toSorted((a, b) => a.id.localeCompare(b.id));
  // Backward pass uses actual free working intervals and each person's daily capacity.
  // It is an urgency bound, not a promise that competing tasks all fit together.
  for (const task of topological.toReversed()) {
    let finish = min(task.dueAt ?? horizon, horizon);
    for (const successor of tasks.filter((t) => t.dependsOn?.includes(task.id)))
      finish = min(finish, latestStart.get(successor.id) ?? earliest);
    for (const item of reserved.filter((a) =>
      plan.tasks.find((t) => t.id === a.taskId)?.dependsOn?.includes(task.id),
    ))
      finish = min(finish, item.startAt);
    latestFinish.set(task.id, finish);
    let best: string | undefined;
    for (const person of membersFor(task)) {
      let left = task.durationMinutes;
      let start: string | undefined;
      for (const day of days.toReversed()) {
        // Scan the full gaps backwards; capacity is allocated from the latest gap.
        const window = availableWindow(plan, person.id, day);
        if (!window) continue;
        const gaps = freeWorkdaySlots(
          plan,
          { ...person, capacityMinutes: 1440 },
          day,
          reserved,
          Infinity,
          { earliestStart: earliest, latestEnd: finish },
        );
        let capacity = remainingCapacity(person, day, reserved);
        for (const gap of gaps.toReversed()) {
          const take = Math.min(left, capacity, duration(gap));
          if (!take) continue;
          start = addMinutes(gap.endAt, -take);
          left -= take;
          capacity -= take;
          if (!left) break;
        }
        if (!left) break;
      }
      if (!left && start && (!best || start > best)) best = start;
    }
    latestStart.set(task.id, best ?? earliest);
  }
  const draft = { ...plan, assignments: [...reserved] };
  const assignments: Assignment[] = [],
    unplanned: Plan['unplanned'] = [];
  const remaining = new Map(tasks.map((t) => [t.id, t]));
  const compare = (a: Task, b: Task) =>
    latestFinish.get(a.id)!.localeCompare(latestFinish.get(b.id)!) ||
    rank[a.priority] - rank[b.priority] ||
    a.id.localeCompare(b.id);
  function candidates(task: Task, bookings: Assignment[], notBefore = earliest) {
    const bounds = projectWindow({ ...draft, assignments: bookings }, task);
    if (bounds.issue) return [];
    const start = max(notBefore, bounds.earliestStart ?? earliest);
    const end = min(latestFinish.get(task.id)!, bounds.latestEnd ?? horizon);
    return membersFor(task)
      .map((person) => {
        const slots = placement(plan, person, days, bookings, task, start, end);
        const available = days.reduce((n, day) => {
          const w = availableWindow(plan, person.id, day);
          return (
            n +
            (w
              ? Math.min(
                  person.capacityMinutes,
                  Math.max(
                    0,
                    minutesBetween(max(day + 'T' + w.startTime, earliest), day + 'T' + w.endTime),
                  ),
                )
              : 0)
          );
        }, 0);
        const used = bookings
          .filter((a) => a.personId === person.id && a.startAt < horizon && a.endAt > earliest)
          .reduce((n, a) => n + minutesBetween(max(a.startAt, earliest), min(a.endAt, horizon)), 0);
        return { person, slots, load: available ? used / available : Infinity };
      })
      .filter((c) => c.slots.length)
      .sort(
        (a, b) =>
          endOf(a.slots).localeCompare(endOf(b.slots)) ||
          a.load - b.load ||
          a.person.id.localeCompare(b.person.id),
      );
  }
  while (remaining.size) {
    const task = [...remaining.values()]
      .filter((t) => !(t.dependsOn ?? []).some((id) => remaining.has(id)))
      .sort(compare)[0]!;
    remaining.delete(task.id);
    const options = candidates(task, draft.assignments),
      chosen = options[0];
    if (!chosen) {
      const bounds = projectWindow(draft, task);
      const earlierLower = assignments.filter(
        (a) => rank[plan.tasks.find((t) => t.id === a.taskId)!.priority] > rank[task.priority],
      );
      const titles = [
        ...new Set(
          earlierLower.map((a) => '„' + plan.tasks.find((t) => t.id === a.taskId)!.title + '“'),
        ),
      ];
      unplanned.push({
        taskId: task.id,
        reason:
          bounds.issue ??
          (!membersFor(task).length
            ? 'Keine einplanbare Person im Projektteam vorhanden.'
            : undefined) ??
          `Nicht vollständig bis ${stamp(latestFinish.get(task.id)!)} einplanbar (${hours(task.durationMinutes)} benötigt). Arbeitszeit, Abwesenheiten, Tageskapazität und bestehende Termine begrenzen den Platz; keine Teilplanung gespeichert. Zwischenabschnitte benötigen mindestens 30 Minuten.${titles.length ? ' Frühere Fristen hatten Vorrang, auch bei niedrigerer Priorität: ' + titles.join(', ') + '.' : ''}`,
      });
      continue;
    }
    const finish = endOf(chosen.slots),
      other = options[1];
    const decision = other
      ? endOf(other.slots) !== finish
        ? `${chosen.person.displayName} wird am ${stamp(finish)} fertig; ${other.person.displayName} erst am ${stamp(endOf(other.slots))}.`
        : `Gleiche Fertigstellung am ${stamp(finish)}; ${chosen.person.displayName} hat ${chosen.load < other.load ? 'die geringere Auslastung' : 'bei gleicher Auslastung die kleinere Personen-ID'}.`
      : `${chosen.person.displayName} kann die Aufgabe als einzige verfügbare Person vollständig im Zeitraum erledigen (fertig am ${stamp(finish)}).`;
    const reason = `Planung nach spätestem Fertigstellungstermin (${stamp(latestFinish.get(task.id)!)}), bei Gleichstand nach Priorität. ${decision} ${chosen.slots.length} ${chosen.slots.length === 1 ? 'Termin' : 'Teiltermine'} innerhalb freier Arbeitszeit und Tageskapazität. ${completionNote(task.dueAt, finish)}`;
    for (const slot of chosen.slots) {
      const item: Assignment = {
        ...slot,
        taskId: task.id,
        ...(chosen.slots.length > 1 ? { sharePercent: 100 } : {}),
        state: 'proposed',
        isLocked: false,
        isManual: false,
        reason,
        alternative: null,
      };
      assignments.push(item);
      draft.assignments.push(item);
    }
  }
  // Alternatives are recomputed against the complete proposal, including successors.
  for (const task of tasks) {
    const group = assignments.filter((a) => a.taskId === task.id);
    if (!group.length) continue;
    const options = candidates(
      task,
      draft.assignments.filter((a) => a.taskId !== task.id),
    );
    const alternative =
      options.find((c) => c.person.id !== group[0]!.personId) ??
      candidates(
        task,
        draft.assignments.filter((a) => a.taskId !== task.id),
        addMinutes(group[0]!.startAt, 1),
      ).find((c) => c.person.id === group[0]!.personId);
    if (alternative) {
      group[0]!.alternativeSlots = alternative.slots;
      // Preserve the established one-slot contract; split alternatives use only the full list.
      if (group.length === 1 && alternative.slots.length === 1)
        group[0]!.alternative = alternative.slots[0]!;
    }
  }
  return { assignments, unplanned };
}
