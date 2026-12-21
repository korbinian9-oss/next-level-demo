import {
  addMinutes,
  minutesBetween,
  stackOverlappingAssignments,
} from '../backend/domain/planner.ts';
import { assignmentKey, type Assignment } from '../shared/planning.ts';

export const minutesPerDay = 24 * 60;
export const clockMinutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const dayPercent = (minutes: number) => `${(minutes / minutesPerDay) * 100}%`;
const dropStep = 15;

export function weekDropStart(
  startAt: string,
  grabbed: { date: string; minute: number },
  target: { date: string; minute: number },
) {
  const grabbedMidnight = `${grabbed.date}T00:00`;
  const targetMidnight = `${target.date}T00:00`;
  // Snap the movement, keeping the offset from the point grabbed on a multi-day bar.
  const shift = Math.round((target.minute - grabbed.minute) / dropStep) * dropStep;
  return addMinutes(targetMidnight, minutesBetween(grabbedMidnight, startAt) + shift);
}

// A card can be much wider than its time bar. For an existing appointment
// snap the distance travelled so a vertical drag preserves even an odd start minute.
export function dayDropMinute(cursor: number, origin?: { start: number; cursor: number }) {
  const start = origin?.start ?? 0;
  const steps = Math.round((cursor - (origin?.cursor ?? 0)) / dropStep);
  const latest = minutesPerDay - 1;
  const lastStep = Math.floor((latest - start) / dropStep);
  // A continuation in the day view keeps its original start on the earlier day.
  return Math.max(Math.min(0, start), start + Math.min(steps, lastStep) * dropStep);
}

// Paint one interval per task. Reserve the touched calendar columns for its label,
// including a short overnight job, without rounding the colored bar to whole days.
export function layoutWeek(assignments: Assignment[], firstDate: string) {
  const midnight = firstDate + 'T00:00';
  const limit = 7 * minutesPerDay;
  const slots = assignments.flatMap((assignment) => {
    const from = minutesBetween(midnight, assignment.startAt);
    const to = minutesBetween(midnight, assignment.endAt);
    const start = Math.max(0, from);
    const end = Math.min(limit, to);
    if (start >= end) return [];
    const first = Math.floor(start / minutesPerDay);
    const after = Math.ceil(end / minutesPerDay);
    return [
      {
        assignment,
        start,
        end,
        first,
        after,
        continuesBefore: from < 0,
        continuesAfter: to > limit,
      },
    ];
  });
  const rows = stackOverlappingAssignments(
    slots.map(({ assignment, first, after }) => ({
      ...assignment,
      taskId: assignmentKey(assignment),
      startAt: addMinutes(midnight, first * minutesPerDay),
      endAt: addMinutes(midnight, after * minutesPerDay),
    })),
  );
  return slots.map((slot) => ({ ...slot, row: rows[assignmentKey(slot.assignment)]! }));
}

// Reserve four hours of horizontal space for short labels on the 24-hour grid.
const minCardMinutes = 4 * 60;

export function layoutDay(assignments: Assignment[], date: string) {
  const midnight = `${date}T00:00`;
  const minuteOnDay = (moment: string) => {
    const day = moment.slice(0, 10);
    if (day < date) return 0;
    if (day > date) return minutesPerDay;
    return clockMinutes(moment.slice(11));
  };
  const slots = assignments.map((assignment) => {
    const start = minuteOnDay(assignment.startAt);
    const end = minuteOnDay(assignment.endAt);
    const cardStart = Math.min(start, minutesPerDay - minCardMinutes);
    const cardEnd = Math.max(end, cardStart + minCardMinutes);
    return { assignment, start, end, cardStart, cardEnd };
  });
  const rows = stackOverlappingAssignments(
    slots.map(({ assignment, cardStart, cardEnd }) => ({
      ...assignment,
      taskId: assignmentKey(assignment),
      startAt: addMinutes(midnight, cardStart),
      endAt: addMinutes(midnight, cardEnd),
    })),
  );
  return slots.map((slot) => ({ ...slot, row: rows[assignmentKey(slot.assignment)]! }));
}
