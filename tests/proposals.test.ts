import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateScheduleProposal,
  minutesBetween,
  proposalProblem,
  taskConflicts,
} from '../backend/domain/planner.ts';
import { planningService, type PlanningStore } from '../backend/application/planning.ts';
import { alternativePlan, taskAlternative, type Command, type Plan } from '../shared/planning.ts';
import { demos, monday, now, small } from './fixtures.ts';
const total = (plan: Plan) =>
  plan.assignments.reduce((n, a) => n + minutesBetween(a.startAt, a.endAt), 0);
function generate(plan: Plan, time = now) {
  const result = { ...plan, ...generateScheduleProposal(plan, monday, time) };
  assert.deepEqual(taskConflicts(result), {});
  for (const a of result.assignments) assert.equal(proposalProblem(result, a, a), undefined);
  return result;
}
test('demo comparison: measured baseline 8c9f361 and full new plan', () => {
  let count = 0,
    effort = 0,
    late = 0;
  for (const source of demos()) {
    const plan = generate(source);
    assert.equal(new Set(plan.assignments.map((a) => a.taskId)).size, 12);
    assert.equal(plan.unplanned.length, 0);
    count += 12;
    effort += total(plan);
    late += plan.assignments.filter(
      (a) => a.endAt > source.tasks.find((t) => t.id === a.taskId)!.dueAt!,
    ).length;
    for (const t of source.tasks) {
      const parts = plan.assignments.filter((a) => a.taskId === t.id);
      assert.equal(new Set(parts.map((a) => a.personId)).size, 1);
      assert.equal(total({ ...plan, assignments: parts }), t.durationMinutes);
      if (parts.length > 1) assert(parts.every((a) => a.sharePercent === 100));
    }
  }
  assert.equal(count, 36);
  assert.equal(effort, 12948);
  assert.equal(late, 0);
  console.table([
    { version: 'Before (8c9f361)', tasks: 18, minutes: 2400, late: 0 },
    { version: 'After', tasks: count, minutes: effort, late },
  ]);
});
test('all input orders, including dependencies, give exactly the same proposal', () => {
  for (const p of demos()) {
    const reorder = {
      ...p,
      tasks: p.tasks.toReversed().map((t) => ({ ...t, dependsOn: t.dependsOn?.toReversed() })),
      people: p.people.toReversed(),
      rules: p.rules.toReversed(),
      exceptions: p.exceptions.toReversed(),
      projects: p.projects?.map((project) => ({
        ...project,
        memberIds: project.memberIds.toReversed(),
      })),
    };
    assert.deepEqual(
      generateScheduleProposal(reorder, monday, now),
      generateScheduleProposal(p, monday, now),
    );
  }
});
test('overload: priorities break equal deadlines and rejected work has no partial bookings', () => {
  const p = small([420, 120, 60]);
  p.tasks[0]!.priority = 'high';
  p.tasks[1]!.priority = 'low';
  p.tasks[2]!.priority = 'medium';
  const result = generate(p);
  assert.deepEqual(
    new Set(result.assignments.map((a) => a.taskId)),
    new Set([p.tasks[0]!.id, p.tasks[2]!.id]),
  );
  assert.match(result.unplanned[0]!.reason, /Nicht vollständig.*keine Teilplanung/s);
});
test('an earlier low priority deadline cannot displace important work silently', () => {
  const p = small([420, 120]);
  p.tasks[0]!.priority = 'low';
  p.tasks[0]!.dueAt = monday + 'T16:00';
  p.tasks[1]!.priority = 'high';
  const r = generate(p);
  assert.equal(r.assignments[0]!.taskId, p.tasks[0]!.id);
  assert.match(r.unplanned[0]!.reason, /Frühere Fristen.*niedrigerer Priorität/);
});
test('long task skips absence, obeys part-time and existing bookings; starts midday', () => {
  const p = small([600]);
  p.people[0]!.capacityMinutes = 240;
  p.tasks[0]!.dueAt = null;
  p.rules = [1, 2, 3, 4, 5].map((weekday) => ({ ...p.rules[0]!, weekday }));
  p.exceptions = [
    { personId: p.people[0]!.id, date: '2027-01-12', startTime: null, endTime: null },
  ];
  const blocker = {
    taskId: 'blocker',
    personId: p.people[0]!.id,
    startAt: '2027-01-13T09:00',
    endAt: '2027-01-13T11:00',
    state: 'confirmed' as const,
    isLocked: true,
    isManual: true,
    reason: 'Fix',
    alternative: null,
  };
  p.tasks.push({ ...p.tasks[0]!, id: 'blocker', durationMinutes: 120, status: 'scheduled' });
  p.assignments = [blocker];
  const result = generateScheduleProposal(p, monday, monday + 'T14:00');
  const parts = result.assignments;
  assert(parts.length > 1);
  assert(parts.every((a) => a.startAt >= monday + 'T14:00' && !a.startAt.startsWith('2027-01-12')));
  assert.equal(total({ ...p, assignments: parts }), 600);
  assert.deepEqual(taskConflicts({ ...p, assignments: [blocker, ...parts] }), {});
  assert.deepEqual(p.assignments, [blocker]);
});
test('short task waits for one continuous block, without splitting at an appointment', () => {
  const p = small([120]);
  p.assignments = [
    {
      taskId: 'fixed',
      personId: p.people[0]!.id,
      startAt: monday + 'T10:00',
      endAt: monday + 'T11:00',
      state: 'confirmed',
      isLocked: true,
      isManual: true,
      reason: 'Fix',
      alternative: null,
    },
  ];
  const r = generateScheduleProposal(p, monday, now);
  assert.equal(r.assignments.length, 1);
  assert.equal(r.assignments[0]!.startAt, monday + 'T11:00');
});
test('minimum intermediate segment is 30 minutes, short final remainder allowed', () => {
  const p = small([490]);
  p.tasks[0]!.dueAt = null;
  p.rules.push({ ...p.rules[0]!, weekday: 2 });
  const r = generate(p);
  assert.equal(r.assignments.length, 2);
  assert.equal(minutesBetween(r.assignments[1]!.startAt, r.assignments[1]!.endAt), 10);
});
test('successor starts after the last segment, and urgency travels backwards through real part-time hours', () => {
  const p = small([360, 120, 60]);
  p.people[0]!.capacityMinutes = 240;
  p.rules = [1, 2, 3].map((weekday) => ({ ...p.rules[0]!, weekday, endTime: '13:00' }));
  p.projects = [{ id: 'p', name: 'Projekt', memberIds: [p.people[0]!.id] }];
  p.tasks[0]!.dueAt = null;
  p.tasks[1]!.dueAt = '2027-01-12T13:00';
  p.tasks[0]!.projectId = 'p';
  p.tasks[1]!.projectId = 'p';
  p.tasks[1]!.dependsOn = [p.tasks[0]!.id];
  p.tasks[2]!.dueAt = '2027-01-13T13:00';
  const r = generate(p);
  assert.equal(r.unplanned.length, 0);
  const first = r.assignments.filter((a) => a.taskId === p.tasks[0]!.id);
  const next = r.assignments.find((a) => a.taskId === p.tasks[1]!.id)!;
  assert.equal(first.length, 2);
  assert(next.startAt >= first.at(-1)!.endAt);
});
test('equal completion chooses lower utilization before person ID', () => {
  const p = small([60]);
  const a = p.people[0]!,
    b = { ...a, id: 'z-person', displayName: 'Second' };
  p.people.push(b);
  p.rules.push({ ...p.rules[0]!, personId: b.id });
  p.assignments = [
    {
      taskId: 'busy',
      personId: a.id,
      startAt: monday + 'T15:00',
      endAt: monday + 'T16:00',
      state: 'confirmed',
      isLocked: false,
      isManual: true,
      reason: 'Fix',
      alternative: null,
    },
  ];
  assert.equal(generateScheduleProposal(p, monday, now).assignments[0]!.personId, b.id);
});
test('empty or expired week and impossible deadlines produce explicit failures', () => {
  for (const kind of ['expired', 'empty', 'deadline']) {
    const p = small();
    if (kind === 'empty') p.rules = [];
    if (kind === 'deadline') p.tasks[0]!.dueAt = monday + 'T08:00';
    const r = generateScheduleProposal(p, monday, kind === 'expired' ? '2027-01-18T07:00' : now);
    assert.equal(r.assignments.length, 0);
    assert.equal(r.unplanned.length, 1);
    assert.match(r.unplanned[0]!.reason, /Nicht vollständig/);
  }
});
export function memoryService(source: Plan) {
  let current = structuredClone(source),
    previous: Plan | null = null;
  const store: PlanningStore = {
    read: async () => structuredClone(current),
    update: async (_id, revision, change) => {
      assert.equal(revision, current.revision);
      const r = change(structuredClone(current), previous && structuredClone(previous));
      if (r) {
        current = { ...r.plan, revision: current.revision + 1 };
        previous = r.previous;
      }
      return structuredClone(current);
    },
  };
  const app = planningService(store, () => new Date('2027-01-11T06:00:00Z'));
  return {
    read: () => store.read('demo'),
    command: async (command: Command) =>
      app.mutate('demo', {
        role: 'project_manager',
        actorId: source.people.find((p) => p.role === 'project_manager')!.id,
        revision: current.revision,
        command,
      }),
  };
}
test('whole-task alternative, split move, approval, backlog, restore and discard', async () => {
  const p = demos()[0]!,
    app = memoryService(p);
  let r = await app.command({ type: 'generate', startDate: monday });
  const long = p.tasks.find(
    (t) =>
      r.assignments.filter((a) => a.taskId === t.id).length > 1 && taskAlternative(r, t.id).length,
  )!;
  assert(taskAlternative(r, long.id).length > 0);
  const alt = alternativePlan(r, long.id);
  const wanted = alt.assignments
    .filter((a) => a.taskId === long.id)
    .map((a) => [a.personId, a.startAt, a.endAt]);
  r = await app.command({ type: 'alternative', taskId: long.id });
  assert.deepEqual(
    r.assignments.filter((a) => a.taskId === long.id).map((a) => [a.personId, a.startAt, a.endAt]),
    wanted,
  );
  const part = r.assignments.find((a) => a.taskId === long.id)!;
  r = await app.command({
    type: 'move',
    taskId: long.id,
    from: part,
    personId: part.personId,
    startAt: part.startAt,
    isLocked: true,
  });
  assert(r.assignments.find((a) => a.taskId === long.id)!.isLocked);
  r = await app.command({ type: 'accept' });
  assert(r.assignments.every((a) => a.state === 'confirmed' && !a.alternativeSlots));
  const saved = structuredClone(r.assignments);
  r = await app.command({ type: 'backlog', taskId: long.id });
  assert(!r.assignments.some((a) => a.taskId === long.id));
  r = await app.command({ type: 'restore' });
  assert.deepEqual(r.assignments, saved);
  r = await app.command({ type: 'generate', startDate: monday });
  assert.deepEqual(r.assignments, saved);
  r = await app.command({ type: 'discard' });
  assert.deepEqual(r.assignments, saved);
});
test('duration edit invalidates every draft segment, metadata edits affect the complete group', async () => {
  const p = demos()[0]!,
    app = memoryService(p);
  let r = await app.command({ type: 'generate', startDate: monday });
  const task = p.tasks.find((t) => t.durationMinutes === 1080)!;
  r = await app.command({ ...task, type: 'saveTask', priority: 'high' });
  const group = r.assignments.filter((a) => a.taskId === task.id);
  assert(group.length > 1);
  assert(new Set(group.map((a) => a.reason)).size === 1);
  r = await app.command({ ...task, type: 'saveTask', durationMinutes: 1000 });
  assert(!r.assignments.some((a) => a.taskId === task.id));
  assert.match(
    r.unplanned.find((u) => u.taskId === task.id)!.reason,
    /Aufwand oder Vorgänger geändert/,
  );
});

test('regeneration retains every locked segment and its proposed predecessors unchanged', () => {
  const p = generate(demos()[0]!);
  const fixed = p.assignments.find((a) => a.sharePercent === 100)!;
  fixed.isLocked = true;
  const before = structuredClone(p.assignments.filter((a) => a.taskId === fixed.taskId));
  const r = generateScheduleProposal(p, monday, now);
  assert(!r.assignments.some((a) => a.taskId === fixed.taskId));
  assert.deepEqual(
    p.assignments.filter((a) => a.taskId === fixed.taskId),
    before,
  );
});
test('duration changes invalidate split descendants together and never remove locked work', async () => {
  const p = demos()[0]!,
    app = memoryService(p);
  let r = await app.command({ type: 'generate', startDate: monday });
  const task = p.tasks.find((t) => t.durationMinutes === 660)!;
  r = await app.command({ ...task, type: 'saveTask', durationMinutes: 600 });
  assert(!r.assignments.some((a) => a.taskId === task.id));
  for (const next of p.tasks.filter((t) => t.dependsOn?.includes(task.id)))
    assert(!r.assignments.some((a) => a.taskId === next.id));
});
test('daily capacity does not force a short task into artificial pieces before a usable block', () => {
  const p = small([120]);
  p.people[0]!.capacityMinutes = 240;
  p.assignments = [
    {
      taskId: 'busy',
      personId: p.people[0]!.id,
      startAt: monday + 'T10:00',
      endAt: monday + 'T11:00',
      state: 'confirmed',
      isLocked: true,
      isManual: true,
      reason: 'Fix',
      alternative: null,
    },
  ];
  const r = generateScheduleProposal(p, monday, now);
  assert.equal(r.assignments.length, 1);
  assert.equal(r.assignments[0]!.startAt, monday + 'T11:00');
});

test('locked split drafts reject duration changes without modifying the plan', async () => {
  const p = demos()[0]!,
    app = memoryService(p);
  let r = await app.command({ type: 'generate', startDate: monday });
  const part = r.assignments.find((a) => a.sharePercent === 100)!;
  r = await app.command({
    type: 'move',
    taskId: part.taskId,
    from: part,
    personId: part.personId,
    startAt: part.startAt,
    isLocked: true,
  });
  const task = r.tasks.find((t) => t.id === part.taskId)!;
  await assert.rejects(
    app.command({ ...task, type: 'saveTask', durationMinutes: task.durationMinutes + 1 }),
  );
  assert.deepEqual(await app.read(), r);
});
