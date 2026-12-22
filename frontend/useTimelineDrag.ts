import { useEffect, useRef, useState, type DragEvent } from 'react';
import { addMinutes, availableWindow, minutesBetween } from '../backend/domain/planner.ts';
import { assignmentKey, type Assignment, type Command, type Plan } from '../shared/planning.ts';
import { projectIssue } from '../backend/domain/projects.ts';
import { segmentMoveIssue } from '../backend/domain/distribution.ts';
import { previewWorkdaySchedule } from '../backend/domain/workday-schedule.ts';
import { manualScheduleIssue } from '../backend/domain/manual-schedule.ts';
import { personLabel } from './format.ts';
import { previewPlacement } from './placement.ts';
import { dayDropMinute, minutesPerDay, weekDropStart } from './timelineLayout.ts';

type Move = Extract<Command, { type: 'move' }>;
type Schedule = Extract<Command, { type: 'schedule' }>;
type Pointer = { x: number; y: number };
type CalendarPoint = { date: string; minute: number };
type DragSource = {
  task: Plan['tasks'][number];
  button: HTMLElement;
  origin?: { assignment: Assignment; grip: CalendarPoint };
};
type MoveTarget = {
  kind: 'move';
  command: Move;
  name: string;
  endAt: string;
  warnings: string[];
  blocked?: string;
  automatic?: boolean;
  schedule?: Schedule;
};
type DropTarget = MoveTarget | { kind: 'backlog'; command: Extract<Command, { type: 'backlog' }> };
type DropReview = MoveTarget & { title: string };

function minuteAt(lane: HTMLElement, x: number) {
  const { left, width } = lane.getBoundingClientRect();
  return ((x - left) * minutesPerDay) / width;
}

// A continuous week bar spans multiple drop cells. Hit-test the calendar
// column under the pointer even if the pointer is over the bar's label.
function laneAt(element: Element | null, x: number) {
  const lane = element?.closest<HTMLElement>('[data-person-id][data-date]');
  if (lane) return lane;
  const week = element?.closest('.team-timeline__week');
  if (!week) return;
  return Array.from(week.querySelectorAll<HTMLElement>('[data-person-id][data-date]')).find(
    (cell) => {
      const rect = cell.getBoundingClientRect();
      return x >= rect.left && x < rect.right;
    },
  );
}

function resolveTarget(
  plan: Plan,
  { task, origin }: DragSource,
  lane: HTMLElement,
  pointer: Pointer,
  dayView: boolean,
): MoveTarget | undefined {
  const { personId, date } = lane.dataset;
  const person = plan.people.find((p) => p.id === personId);
  if (!date || !person) return;
  const midnight = date + 'T00:00';
  const minute = minuteAt(lane, pointer.x);
  let startAt: string;
  if (dayView) {
    const minutes = dayDropMinute(
      minute,
      origin && {
        start: minutesBetween(midnight, origin.assignment.startAt),
        cursor: origin.grip.minute,
      },
    );
    startAt = addMinutes(midnight, minutes);
  } else if (origin) {
    startAt = weekDropStart(origin.assignment.startAt, origin.grip, { date, minute });
  } else {
    startAt = `${date}T${availableWindow(plan, person.id, date)?.startTime ?? '09:00'}`;
  }
  const source = origin?.assignment;
  const from =
    source?.sharePercent !== undefined
      ? { personId: source.personId, startAt: source.startAt, endAt: source.endAt }
      : undefined;
  const preview = previewPlacement(plan, task, person, startAt, 'drag', undefined, from);
  if (!preview) return;
  const target = { personId: person.id, startAt, endAt: preview.endAt };
  const blocked =
    projectIssue(plan, task.id, target) ??
    (from &&
      source &&
      segmentMoveIssue(
        plan.assignments.filter((item) => item.taskId === task.id && item !== source),
        source,
        target,
      ));
  return {
    kind: 'move',
    command: {
      type: 'move',
      taskId: task.id,
      personId: person.id,
      startAt,
      isLocked: origin?.assignment.isLocked ?? false,
      ...(from ? { from } : {}),
    },
    ...preview,
    blocked,
    warnings: blocked ? [blocked] : preview.warnings,
    name: personLabel(plan.people, person.id),
  };
}

function distributeDrop(plan: Plan, source: DragSource, next: MoveTarget): MoveTarget {
  const assignment = source.origin?.assignment;
  const retained = plan.assignments.filter((a) => a.taskId === source.task.id && a !== assignment);
  const duration =
    assignment?.sharePercent !== undefined
      ? minutesBetween(assignment.startAt, assignment.endAt)
      : source.task.durationMinutes;
  const result = previewWorkdaySchedule(
    plan,
    source.task.id,
    [
      {
        personId: next.command.personId,
        minutes: duration,
        sharePercent: assignment?.sharePercent ?? 100,
        startAt: next.command.startAt,
      },
    ],
    retained,
  );
  if (result.error)
    return { ...next, automatic: true, blocked: result.error, warnings: [result.error] };
  const schedule: Schedule = {
    type: 'schedule',
    taskId: source.task.id,
    durationMinutes: source.task.durationMinutes,
    isLocked: assignment?.isLocked ?? false,
    placements: [
      ...retained.map((a) => ({
        personId: a.personId,
        startAt: a.startAt,
        endAt: a.endAt,
        sharePercent: a.sharePercent ?? 100,
        isLocked: a.isLocked,
      })),
      ...result.slots.map((s) => ({ ...s, isLocked: assignment?.isLocked ?? false })),
    ],
  };
  const blocked =
    manualScheduleIssue(plan, schedule) ??
    schedule.placements.map((p) => projectIssue(plan, source.task.id, p)).find(Boolean);
  const warnings = result.slots.flatMap(
    (slot) =>
      previewPlacement(
        plan,
        source.task,
        plan.people.find((p) => p.id === slot.personId)!,
        slot.startAt,
        'editor',
        slot.endAt,
      )?.warnings ?? [],
  );
  return {
    ...next,
    automatic: true,
    schedule,
    endAt: result.slots.at(-1)?.endAt ?? next.endAt,
    blocked,
    warnings: blocked ? [blocked] : [...new Set(warnings)],
  };
}

// A browser cannot see the scroll boundaries behind our sticky row and column.
function edgeSpeed(position: number, start: number, end: number) {
  const size = end - start;
  const margin = Math.min(30, size / 4);
  const speed = Math.min(360, 2 * size);
  if (position < start - margin || position > end) return 0;
  if (position < start + margin) return -speed;
  if (position > end - margin) return speed;
  return 0;
}

export function useTimelineDrag(
  plan: Plan,
  enabled: boolean,
  dayView: boolean,
  firstDate: string,
  submit: (command: Command) => Promise<boolean>,
) {
  const active = useRef<DragSource>(undefined);
  const frame = useRef(0);
  const scrolling = useRef<{ pointer: Pointer; time: number; left: number; top: number }>(
    undefined,
  );
  const [target, setTarget] = useState<DropTarget>();
  const [review, setReview] = useState<DropReview>();

  function clearPreview() {
    cancelAnimationFrame(frame.current);
    scrolling.current = undefined;
    setTarget(undefined);
  }
  function finish() {
    active.current = undefined;
    clearPreview();
  }
  useEffect(() => {
    finish();
    setReview(undefined);
    return () => cancelAnimationFrame(frame.current);
  }, [plan, enabled, dayView, firstDate]);

  function start(event: DragEvent) {
    const button = (event.target as Element).closest<HTMLElement>('[draggable="true"][data-task]');
    const task = plan.tasks.find((item) => item.id === button?.dataset.task);
    if (
      !enabled ||
      review ||
      !button ||
      !task ||
      task.status === 'in_progress' ||
      task.status === 'done'
    )
      return;
    const assignment = plan.assignments.find((item) => assignmentKey(item) === button.dataset.slot);
    const lane = laneAt(button, event.clientX);
    const date = lane?.dataset.date;
    if (assignment && (!lane || !date)) {
      event.preventDefault();
      return;
    }
    const origin =
      assignment && lane && date
        ? { assignment, grip: { date, minute: minuteAt(lane, event.clientX) } }
        : undefined;
    active.current = { task, button, origin };
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
  }

  function locate(region: HTMLElement, pointer: Pointer): DropTarget | undefined {
    const source = active.current;
    const element = document.elementFromPoint(pointer.x, pointer.y);
    if (!source || !element || !region.contains(element)) return;
    if (element.closest('[data-backlog-dropzone]') && source.origin)
      return { kind: 'backlog', command: { type: 'backlog', taskId: source.task.id } };
    const lane = laneAt(element, pointer.x);
    if (lane) return resolveTarget(plan, source, lane, pointer, dayView);
  }

  function preview(region: HTMLElement, pointer: Pointer) {
    const next = locate(region, pointer);
    setTarget((old) => {
      if (old?.kind === 'backlog' && next?.kind === 'backlog') return old;
      if (
        old?.kind === 'move' &&
        next?.kind === 'move' &&
        old.command.personId === next.command.personId &&
        old.command.startAt === next.command.startAt
      )
        return old;
      return next;
    });
    return next;
  }

  function scroll(region: HTMLElement, time: number) {
    const state = scrolling.current;
    const corner = region.querySelector('.team-timeline__corner')?.getBoundingClientRect();
    if (!state || !corner) return;
    const { pointer } = state;
    const rect = region.getBoundingClientRect();
    const dx = edgeSpeed(pointer.x, corner.right, rect.right);
    const dy = edgeSpeed(pointer.y, corner.bottom, Math.min(rect.bottom, window.innerHeight));
    if (!dx && !dy) {
      scrolling.current = undefined;
      return;
    }
    // Chromium also scrolls during a native drag. Use absolute positions to avoid
    // adding the browser's own movement to ours, and keep the speed independent of refresh rate.
    const seconds = Math.min(50, Math.max(0, time - state.time)) / 1000;
    state.time = time;
    const { left, top } = state;
    state.left = Math.max(
      0,
      Math.min(region.scrollWidth - region.clientWidth, state.left + dx * seconds),
    );
    state.top = Math.max(
      0,
      Math.min(region.scrollHeight - region.clientHeight, state.top + dy * seconds),
    );
    if (seconds && left === state.left && top === state.top) {
      scrolling.current = undefined;
      return;
    }
    region.scrollTo(state.left, state.top);
    preview(region, pointer);
    frame.current = requestAnimationFrame((next) => scroll(region, next));
  }

  function over(event: DragEvent<HTMLDivElement>) {
    if (!active.current || !enabled) return;
    event.preventDefault();
    const region = event.currentTarget;
    const pointer = { x: event.clientX, y: event.clientY };
    region.style.setProperty('--drop-x', pointer.x + 'px');
    region.style.setProperty('--drop-y', pointer.y + 'px');
    if (scrolling.current) scrolling.current.pointer = pointer;
    else {
      scrolling.current = {
        pointer,
        time: performance.now(),
        left: region.scrollLeft,
        top: region.scrollTop,
      };
      frame.current = requestAnimationFrame((time) => scroll(region, time));
    }
    const next = preview(region, pointer);
    event.dataTransfer.dropEffect = next ? 'move' : 'none';
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    const source = active.current;
    if (!source || !enabled || review) return;
    event.preventDefault();
    const next = locate(event.currentTarget, { x: event.clientX, y: event.clientY });
    finish();
    if (!next) return;
    if (next.kind === 'move') {
      const { personId, startAt } = next.command;
      const assignment = source.origin?.assignment;
      if (assignment?.personId === personId && assignment.startAt === startAt) return;
      if (
        next.warnings.some((w) =>
          /Tageskapazität|Außerhalb der Arbeitszeit|Nicht verfügbar|Zeitüberschneidung/.test(w),
        )
      ) {
        const distributed = distributeDrop(plan, source, next);
        source.button.focus({ preventScroll: true });
        setReview({ ...distributed, title: source.task.title });
        return;
      }
      if (next.warnings.length) {
        const person = plan.people.find((item) => item.id === personId)!;
        const details = previewPlacement(
          plan,
          source.task,
          person,
          startAt,
          'editor',
          undefined,
          next.command.from,
        );
        source.button.focus({ preventScroll: true });
        setReview({
          ...next,
          warnings: next.blocked ? next.warnings : (details?.warnings ?? next.warnings),
          title: source.task.title,
        });
        return;
      }
    }
    void submit(next.command);
  }

  return {
    target,
    review,
    cancelDrop: () => setReview(undefined),
    confirmDrop() {
      if (!review || !enabled || review.blocked) return;
      setReview(undefined);
      void submit(review.schedule ?? review.command);
    },
    handlers: {
      onDragStart: start,
      onDragOver: over,
      onDrop: drop,
      onDragEnd: finish,
      onDragLeave(event: DragEvent<HTMLDivElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) clearPreview();
      },
    },
  };
}
