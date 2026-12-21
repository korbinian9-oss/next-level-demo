import { hours as workingHours } from '../shared/hours.ts';
import {
  addMinutes,
  minutesBetween,
  deadlineNote,
  inspectWorkday,
  overlapLabel,
  scheduledEnd,
} from '../backend/domain/planner.ts';
import { sameSlot, type Slot, type Plan } from '../shared/planning.ts';

export const placementDate = (value: string) => value.slice(0, 10).split('-').reverse().join('.');

export function formatTaskDuration(minutes: number) {
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (!days) return workingHours(minutes);
  return [
    days === 1 ? '1 Tag' : `${days} Tage`,
    hours ? `${hours} Std.` : '',
    rest ? `${rest} Min.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function previewPlacement(
  plan: Plan,
  task: Plan['tasks'][number],
  person: Plan['people'][number],
  startAt: string,
  mode: 'editor' | 'drag' = 'editor',
  explicitEndAt?: string,
  from?: Slot,
) {
  const endAt =
    explicitEndAt ??
    scheduledEnd(startAt, from ? minutesBetween(from.startAt, from.endAt) : task.durationMinutes);
  if (!endAt || endAt <= startAt) return;
  const slot = { taskId: task.id, personId: person.id, startAt, endAt };
  const startDate = startAt.slice(0, 10);
  const endDate = endAt.slice(0, 10);
  const messages = new Map<string, { label: string; dates: string[] }>();
  const warn = (key: string, label: string, date: string) => {
    const entry = messages.get(key) ?? { label, dates: [] };
    entry.dates.push(placementDate(date));
    messages.set(key, entry);
  };
  for (
    let date = startDate;
    `${date}T00:00` < endAt;
    date = addMinutes(date + 'T00:00', 1440).slice(0, 10)
  ) {
    const day = inspectWorkday(plan, person, date, slot, from);
    const segment = day.assignments.find(
      (item) =>
        item.taskId === task.id &&
        (!from ||
          sameSlot(item, {
            ...slot,
            startAt: slot.startAt < date + 'T00:00' ? date + 'T00:00' : slot.startAt,
            endAt: slot.endAt > date + 'T23:59' ? addMinutes(date + 'T00:00', 1440) : slot.endAt,
          })),
    );
    if (segment) {
      const { collisions, outsideHours, overCapacity } = day.conflictsFor(segment);
      const [first] = collisions;
      if (first) {
        const label =
          mode === 'drag'
            ? 'Zeitüberschneidung'
            : overlapLabel(collisions, plan.tasks.find((item) => item.id === first.taskId)?.title);
        warn('overlap', label, date);
      }
      if (outsideHours) {
        const label = day.window ? 'Außerhalb der Arbeitszeit' : 'Nicht verfügbar';
        warn(label, label, date);
      }
      if (overCapacity) warn('capacity', 'Tageskapazität überschritten', date);
    }
    if (date === endDate) break;
  }
  const warnings = [...messages.entries()].map(([key, { label, dates }]) => {
    if (mode === 'drag' || startDate === endDate) return label;
    const first = `${label} am ${dates[0]}`;
    if (dates.length === 1) return first;
    if (key === 'overlap')
      return dates.length === 2
        ? `${first}. Weitere Überschneidung am ${dates[1]}.`
        : `${first}. Überschneidungen an ${dates.length - 1} weiteren Tagen.`;
    return dates.length === 2
      ? `${first} und ${dates[1]}`
      : `${first} und an ${dates.length - 1} weiteren Tagen`;
  });
  if (task.dueAt && endAt > task.dueAt) warnings.push(deadlineNote(task.dueAt, endAt));
  return { endAt, warnings };
}
