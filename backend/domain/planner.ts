import { hours } from '../../shared/hours.ts';
import {
  assignmentKey,
  maxTaskMinutes,
  sameSlot,
  moment,
  type Assignment,
  type Plan,
  type Slot,
} from '../../shared/planning.ts';
import { projectIssue } from './projects.ts';

// UTC is used only as a civil calendar calculator, never as the planning timezone.
const civil = (value: string) => Date.parse(`${value}:00Z`);
const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);
const overlaps = (a: Slot, b: Slot) => a.startAt < b.endAt && b.startAt < a.endAt;
const midnight = (date: string) => `${date}T00:00`;

export function addMinutes(moment: string, minutes: number): string {
  return new Date(civil(moment) + minutes * 60_000).toISOString().slice(0, 16);
}

export function minutesBetween(start: string, end: string): number {
  return (civil(end) - civil(start)) / 60_000;
}

export function scheduledEnd(startAt: string, durationMinutes: number): string | null {
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > maxTaskMinutes ||
    !moment.safeParse(startAt).success
  )
    return null;
  const endAt = addMinutes(startAt, durationMinutes);
  // ISO years beyond 9999 start with a plus sign.
  return endAt.startsWith('+') ? null : endAt;
}

export function berlinNow(datetime: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(datetime);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

export function availableWindow(
  plan: Plan,
  personId: string,
  date: string,
): { startTime: string; endTime: string } | null {
  const exception = plan.exceptions.find(
    (entry) => entry.personId === personId && entry.date === date,
  );
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  const window =
    exception ??
    plan.rules.find((entry) => entry.personId === personId && entry.weekday === weekday);
  if (!window?.startTime || !window.endTime || window.startTime >= window.endTime) return null;
  return { startTime: window.startTime, endTime: window.endTime };
}

function dates(startDate: string, days: number): string[] {
  return Array.from({ length: days }, (_, day) =>
    addMinutes(midnight(startDate), day * 1440).slice(0, 10),
  );
}

type Appointment = Slot & Pick<Assignment, 'taskId' | 'sharePercent'>;

function dayEnd(date: string) {
  // On the last supported day, no stored endpoint can reach the following midnight.
  return date === '9999-12-31' ? `${date}T23:59` : addMinutes(midnight(date), 1440);
}

function onDay(assignments: Appointment[], personId: string, date: string) {
  const start = midnight(date);
  const end = dayEnd(date);
  return assignments
    .filter((a) => a.personId === personId && a.startAt < end && a.endAt > start)
    .map((a) => ({
      ...a,
      // Preserve the original segment identity when clipping it at midnight.
      ...(a.sharePercent !== undefined ? { slotKey: assignmentKey(a) } : {}),
      startAt: later(start, a.startAt),
      endAt: earlier(end, a.endAt),
    }));
}

const plannedDuration = (appointments: Slot[]) =>
  appointments.reduce((sum, a) => sum + minutesBetween(a.startAt, a.endAt), 0);

// Build each person's working window once. Later proposals and alternatives use
// the same reservations, including the portion of each multi-day appointment.
type WorkWindow = Slot & {
  remaining: number;
  busy: Appointment[];
};

const byStart = (a: Slot, b: Slot) => a.startAt.localeCompare(b.startAt);

function workWindow(
  plan: Plan,
  person: Plan['people'][number],
  date: string,
  reserved: Appointment[],
  earliest = midnight(date),
): WorkWindow | undefined {
  const hours = availableWindow(plan, person.id, date);
  if (!hours) return;
  const startAt = later(`${date}T${hours.startTime}`, earliest);
  const endAt = `${date}T${hours.endTime}`;
  if (startAt >= endAt) return;
  const busy = onDay(reserved, person.id, date).sort(byStart);
  return {
    personId: person.id,
    startAt,
    endAt,
    busy,
    remaining: person.capacityMinutes - plannedDuration(busy),
  };
}

export function freeWorkdaySlots(
  plan: Plan,
  person: Plan['people'][number],
  date: string,
  reserved: Assignment[],
  maxMinutes: number,
  bounds?: PlacementBounds,
): Slot[] {
  const window = workWindow(plan, person, date, reserved);
  if (!window || window.remaining <= 0) return [];
  let remaining = Math.min(window.remaining, maxMinutes);
  let cursor = bounds?.earliestStart ? later(window.startAt, bounds.earliestStart) : window.startAt;
  const end = bounds?.latestEnd ? earlier(window.endAt, bounds.latestEnd) : window.endAt;
  const slots: Slot[] = [];
  function useGap(limit: string) {
    if (cursor >= limit || remaining <= 0) return;
    const duration = Math.min(remaining, minutesBetween(cursor, limit));
    slots.push({ personId: person.id, startAt: cursor, endAt: addMinutes(cursor, duration) });
    remaining -= duration;
  }
  for (const appointment of window.busy) {
    useGap(earlier(appointment.startAt, end));
    cursor = later(cursor, appointment.endAt);
    if (cursor >= window.endAt || remaining <= 0) break;
  }
  useGap(end);
  return slots;
}

type PlacementBounds = { earliestStart?: string; latestEnd?: string };

export function deadlineNote(dueAt: string | null, endAt: string) {
  if (!dueAt) return '';
  const [year, month, day] = dueAt.slice(0, 10).split('-');
  const due = `${day}.${month}.${year} um ${dueAt.slice(11)} Uhr`;
  return `Fälligkeit am ${due} wird ${endAt > dueAt ? 'überschritten' : 'eingehalten'}.`;
}

const explanations = {
  first: 'Frühestes freies Zeitfenster innerhalb der Arbeitszeit und Tageskapazität.',
  alternative: 'Geprüftes alternatives Zeitfenster.',
  revised: 'Zeitfenster nach Änderung der Aufgabe beibehalten.',
  manual: 'Manuell eingeplant.',
};

export function proposalReason(
  task: Pick<Plan['tasks'][number], 'priority' | 'dueAt'>,
  endAt: string,
  source: keyof typeof explanations,
) {
  const priorityNames = { high: 'hoch', medium: 'mittel', low: 'niedrig' };
  return [
    `Priorität ${priorityNames[task.priority]}.`,
    explanations[source],
    deadlineNote(task.dueAt, endAt),
  ]
    .filter(Boolean)
    .join(' ');
}

export { buildProposal as generateScheduleProposal } from './proposal.ts';

export function stackOverlappingAssignments(assignments: Assignment[]): Record<string, number> {
  const rows: Record<string, number> = {};
  const ends = new Map<string, string[]>();
  for (const assignment of [...assignments].sort(
    (a, b) =>
      a.startAt.localeCompare(b.startAt) ||
      a.endAt.localeCompare(b.endAt) ||
      a.taskId.localeCompare(b.taskId),
  )) {
    const personEnds = ends.get(assignment.personId) ?? [];
    const free = personEnds.findIndex((end) => end <= assignment.startAt);
    const row = free < 0 ? personEnds.length : free;
    rows[assignment.taskId] = row;
    personEnds[row] = assignment.endAt;
    ends.set(assignment.personId, personEnds);
  }
  return rows;
}

// A preview replaces the original slot, including when a task stays on the same day.
export function inspectWorkday(
  plan: Plan,
  person: Plan['people'][number],
  date: string,
  preview?: Appointment,
  replacing?: Slot,
) {
  const start = midnight(date);
  const end = dayEnd(date);
  const window = availableWindow(plan, person.id, date);
  const absent =
    !window && plan.exceptions.some((entry) => entry.personId === person.id && entry.date === date);
  const windowStart = window && `${date}T${window.startTime}`;
  const windowEnd = window && `${date}T${window.endTime}`;
  const availableMinutes =
    windowStart && windowEnd
      ? Math.min(person.capacityMinutes, minutesBetween(windowStart, windowEnd))
      : 0;
  const slots = preview
    ? [
        ...plan.assignments.filter(
          (a) => a.taskId !== preview.taskId || (replacing && !sameSlot(a, replacing)),
        ),
        preview,
      ]
    : plan.assignments;
  const assignments = onDay(slots, person.id, date).sort(
    (a, b) => byStart(a, b) || a.taskId.localeCompare(b.taskId),
  );
  const plannedMinutes = plannedDuration(assignments);
  function conflictsFor(item: Appointment) {
    return {
      outsideHours:
        !windowStart ||
        !windowEnd ||
        later(start, item.startAt) < windowStart ||
        earlier(end, item.endAt) > windowEnd,
      overCapacity: plannedMinutes > person.capacityMinutes,
      collisions: assignments.filter(
        (other) =>
          (other.taskId !== item.taskId || !sameSlot(item, other)) && overlaps(item, other),
      ),
    };
  }
  return { assignments, availableMinutes, plannedMinutes, conflictsFor, window, absent };
}

export function overlapLabel(collisions: Appointment[], title?: string) {
  const first = collisions[0];
  if (!first || !title) return 'Zeitüberschneidung mit einer weiteren Aufgabe';
  const end =
    first.endAt.slice(0, 10) === first.startAt.slice(0, 10) ? first.endAt.slice(11) : '24:00';
  const detail = `Zeitüberschneidung mit „${title}“ (${first.startAt.slice(11)}–${end} Uhr)`;
  if (collisions.length === 1) return detail;
  if (collisions.length === 2) return detail + ' und einer weiteren Aufgabe';
  return detail + ` und ${collisions.length - 1} weiteren Aufgaben`;
}

function addDayConflicts(
  conflicts: Record<string, string[]>,
  day: ReturnType<typeof inspectWorkday>,
  person: Plan['people'][number],
  date: string,
  titles: Map<string, string>,
  slotConflicts?: Record<string, string[]>,
) {
  const calendarDate = date.split('-').reverse().join('.');
  const record = (target: Record<string, string[]>, key: string, reason: string) => {
    const reasons = target[key] ?? [];
    if (!reasons.includes(reason)) reasons.push(reason);
    target[key] = reasons;
  };
  for (const assignment of day.assignments) {
    const add = (reason: string) => {
      const { taskId, slotKey = taskId } = assignment;
      record(conflicts, taskId, slotKey === taskId ? reason : person.displayName + ' · ' + reason);
      if (slotConflicts) record(slotConflicts, slotKey, reason);
    };
    const { outsideHours, overCapacity, collisions } = day.conflictsFor(assignment);
    if (outsideHours)
      add(
        day.window
          ? `Außerhalb der Arbeitszeit am ${calendarDate} (${day.window.startTime}–${day.window.endTime} Uhr).`
          : day.absent
            ? `Abwesenheit am ${calendarDate}.`
            : `Keine Arbeitszeit am ${calendarDate} hinterlegt.`,
      );
    if (overCapacity)
      add(
        `Tageskapazität am ${calendarDate} überschritten (${hours(day.plannedMinutes)} von ${hours(person.capacityMinutes)}).`,
      );
    if (collisions[0])
      add(`${overlapLabel(collisions, titles.get(collisions[0].taskId))} am ${calendarDate}.`);
  }
}

// The task list spans all dates. Inspect occupied days regardless of the visible week.
export function taskConflicts(plan: Plan) {
  const people = new Map(plan.people.map((person) => [person.id, person]));
  const titles = new Map(plan.tasks.map((task) => [task.id, task.title]));
  const groups = new Map<string, { date: string; assignments: Assignment[] }>();
  for (const item of plan.assignments) {
    let date = item.startAt.slice(0, 10);
    while (midnight(date) < item.endAt) {
      const key = item.personId + '/' + date;
      const group = groups.get(key) ?? { date, assignments: [] };
      group.assignments.push(item);
      groups.set(key, group);
      if (date === item.endAt.slice(0, 10)) break;
      date = addMinutes(midnight(date), 1440).slice(0, 10);
    }
  }
  const conflicts: Record<string, string[]> = {};
  for (const { date, assignments } of groups.values()) {
    const person = people.get(assignments[0]!.personId);
    if (!person) continue;
    addDayConflicts(
      conflicts,
      inspectWorkday({ ...plan, assignments }, person, date),
      person,
      date,
      titles,
    );
  }
  return conflicts;
}

export function evaluateConflictsAndWorkload(plan: Plan, startDate: string, days: number) {
  const conflicts: Record<string, string[]> = {};
  const slotConflicts: Record<string, string[]> = {};
  const titles = new Map(plan.tasks.map((task) => [task.id, task.title]));
  let plannedMinutes = 0;
  let availableMinutes = 0;
  for (const date of dates(startDate, days)) {
    for (const person of plan.people) {
      const day = inspectWorkday(plan, person, date);
      plannedMinutes += day.plannedMinutes;
      availableMinutes += day.availableMinutes;
      addDayConflicts(conflicts, day, person, date, titles, slotConflicts);
    }
  }
  return { conflicts, slotConflicts, plannedMinutes, availableMinutes };
}

// A manager may deliberately place a draft outside working hours or across
// another assignment. Only automatic placements block approval.
export function automaticApprovalPlan(plan: Plan) {
  return {
    ...plan,
    // Project dependencies use the complete draft even when checking only automatic occupancy.
    allAssignments: plan.assignments,
    assignments: plan.assignments.filter((item) => item.state === 'confirmed' || !item.isManual),
  };
}

export function proposalProblem(
  plan: Plan & { allAssignments?: Assignment[] },
  item: Assignment,
  slot: Slot,
  earliestStart?: string,
) {
  const task = plan.tasks.find((task) => task.id === item.taskId);
  const person = plan.people.find((person) => person.id === slot.personId);
  if (!task || !person) return 'Die Zuweisung ist nicht mehr möglich.';
  const projectPlan = plan.allAssignments ? { ...plan, assignments: plan.allAssignments } : plan;
  const issue = projectIssue(projectPlan, task.id, slot);
  if (issue) return issue;
  if (earliestStart && slot.startAt < earliestStart)
    return 'Der Beginn liegt in der Vergangenheit.';
  const group = projectPlan.assignments
    .filter((a) => a.taskId === item.taskId)
    .map((a) => (a === item ? { ...a, ...slot } : a));
  if (item.sharePercent !== undefined) {
    if (
      group.reduce((sum, a) => sum + minutesBetween(a.startAt, a.endAt), 0) !==
        task.durationMinutes ||
      (group.some((a) => !a.isManual) &&
        group.some((a) => a.personId !== slot.personId || a.sharePercent !== 100))
    )
      return 'Die Teiltermine passen nicht mehr zum gesamten Aufgabenaufwand.';
  } else if (slot.endAt !== scheduledEnd(slot.startAt, task.durationMinutes))
    return 'Das Zeitfenster passt nicht mehr zur Aufgabe.';
  if (!item.isManual && task.dueAt && group.some((a) => a.endAt > task.dueAt!))
    return 'Die Fälligkeit würde überschritten.';
  const date = slot.startAt.slice(0, 10);
  const candidate = { ...slot, taskId: task.id };
  const candidatePlan = {
    ...plan,
    assignments: [
      ...plan.assignments.filter((a) => a.taskId !== item.taskId),
      ...group.filter((a) => !plan.allAssignments || a.state === 'confirmed' || !a.isManual),
    ],
  };
  const day = inspectWorkday(candidatePlan, person, date);
  const { outsideHours, collisions, overCapacity } = day.conflictsFor(candidate);
  if (!day.availableMinutes) return 'An diesem Tag nicht verfügbar.';
  if (outsideHours) return 'Der Termin liegt außerhalb der Arbeitszeit.';
  if (collisions.length) return 'Dieses Zeitfenster ist bereits belegt.';
  if (overCapacity) return 'Die Tageskapazität würde überschritten.';
}
