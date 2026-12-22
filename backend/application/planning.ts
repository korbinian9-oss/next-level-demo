import { randomUUID } from 'node:crypto';
import {
  alternativePlan,
  taskAlternative,
  sameSlot,
  type Mutation,
  type Plan,
} from '../../shared/planning.ts';
import { previewDistribution, segmentMoveIssue } from '../domain/distribution.ts';
import {
  exceptionDateProblem,
  exceptionDates,
  exceptionRangeMessage,
} from '../../shared/availability.ts';
import {
  automaticApprovalPlan,
  proposalProblem,
  proposalReason,
  berlinNow,
  generateScheduleProposal,
  minutesBetween,
  scheduledEnd,
} from '../domain/planner.ts';
import {
  projectDefinitionIssue,
  projectIssue,
  projectPlanIssue,
  projectStatusIssue,
  retainedAssignments,
} from '../domain/projects.ts';
import { previewRestore } from '../domain/restore.ts';
import { manualScheduleIssue } from '../domain/manual-schedule.ts';
import { PlanningError } from './planning-error.ts';
import { alternativeConsequence } from '../domain/proposal.ts';

const manualReason = 'Manuell eingeplant.';

// A command may leave a validated, locked plan unchanged (including its undo snapshot).
export type PlanChange = (
  plan: Plan,
  previous: Plan | null,
) => { plan: Plan; previous: Plan | null } | null;

export interface PlanningStore {
  read(customerId: string): Promise<Plan>;
  update(customerId: string, expectedRevision: number, change: PlanChange): Promise<Plan>;
}

function findTask(plan: Plan, id: string) {
  const task = plan.tasks.find((task) => task.id === id);
  if (!task) throw new PlanningError(404);
  return task;
}

function findPerson(plan: Plan, id: string) {
  const person = plan.people.find((person) => person.id === id);
  if (!person) throw new PlanningError(404);
  return person;
}

function authorize(plan: Plan, mutation: Mutation) {
  const { role, actorId, command } = mutation;
  if (!actorId || findPerson(plan, actorId).role !== role) throw new PlanningError(403);
  if (role === 'project_manager') return;
  if (
    ['saveRule', 'setUpWorkweek', 'saveWorkweek', 'saveException', 'clearException'].includes(
      command.type,
    )
  ) {
    if ('personId' in command && command.personId === actorId) return;
  }
  if (command.type === 'setStatus') {
    if (
      plan.assignments.some(
        (item) =>
          item.taskId === command.taskId && item.personId === actorId && item.state === 'confirmed',
      )
    )
      return;
  }
  throw new PlanningError(403);
}

function syncStatuses(plan: Plan) {
  const states = new Map(plan.assignments.map((item) => [item.taskId, item.state]));
  for (const task of plan.tasks) {
    if (task.status === 'in_progress' || task.status === 'done') continue;
    const state = states.get(task.id);
    task.status = state ? (state === 'confirmed' ? 'scheduled' : 'proposed') : 'open';
  }
}

function assertEditable(plan: Plan, taskId: string) {
  const task = findTask(plan, taskId);
  if (task.status === 'in_progress' || task.status === 'done') throw new PlanningError(409);
  return task;
}

function assertWindow(startTime: string | null, endTime: string | null) {
  if ((startTime === null) !== (endTime === null)) throw new PlanningError(400);
  if (startTime !== null && endTime !== null && startTime >= endTime) throw new PlanningError(400);
}

function requireScheduledEnd(startAt: string, durationMinutes: number) {
  const endAt = scheduledEnd(startAt, durationMinutes);
  if (!endAt) throw new PlanningError(400);
  return endAt;
}

function assertProjectRule(issue: string | undefined) {
  if (!issue) return;
  const error = new PlanningError(409, issue);
  error.message = issue;
  throw error;
}

function snapshot(plan: Plan) {
  const previous = structuredClone(plan);
  previous.assignments = previous.assignments.filter((item) => item.state === 'confirmed');
  previous.unplanned = [];
  delete previous.restoreIssue;
  syncStatuses(previous);
  return previous;
}

export function planningService(store: PlanningStore, now: () => Date = () => new Date()) {
  return {
    read: (customerId: string) => store.read(customerId),
    async mutate(customerId: string, mutation: Mutation) {
      if (mutation.role === 'reader') throw new PlanningError(403);
      return store.update(customerId, mutation.revision, (plan, previous) => {
        authorize(plan, mutation);
        const command = mutation.command;
        switch (command.type) {
          case 'savePerson': {
            const person = command.id ? findPerson(plan, command.id) : null;
            if (
              person?.role === 'project_manager' &&
              command.role !== person.role &&
              !plan.people.some(
                (other) => other.id !== person.id && other.role === 'project_manager',
              )
            )
              throw new PlanningError(409);
            const value = {
              id: person?.id ?? randomUUID(),
              displayName: command.displayName,
              role: command.role,
              capacityMinutes: command.capacityMinutes,
            };
            if (person) Object.assign(person, value);
            else plan.people.push(value);
            break;
          }
          case 'saveProject': {
            const projects = (plan.projects ??= []);
            const project = projects.find((item) => item.id === command.id);
            if (command.id && !project) throw new PlanningError(404);
            for (const id of command.memberIds) findPerson(plan, id);
            const value = {
              id: project?.id ?? randomUUID(),
              name: command.name,
              memberIds: command.memberIds.toSorted(),
            };
            if (project) Object.assign(project, value);
            else {
              projects.push(value);
              projects.sort((a, b) => a.id.localeCompare(b.id));
            }
            break;
          }
          case 'saveTask': {
            const task = command.id ? findTask(plan, command.id) : null;
            if (task && (task.status === 'in_progress' || task.status === 'done'))
              throw new PlanningError(409);
            const value = {
              id: task?.id ?? randomUUID(),
              title: command.title,
              note: (command.note ?? task?.note) || undefined,
              priority: command.priority,
              durationMinutes: command.durationMinutes,
              dueAt: command.dueAt,
            };
            const timingChanged = task && task.durationMinutes !== value.durationMinutes;
            if (
              timingChanged &&
              plan.assignments.some(
                (item) =>
                  item.taskId === value.id &&
                  item.sharePercent !== undefined &&
                  (item.state === 'confirmed' || item.isLocked),
              )
            )
              throw new PlanningError(409);
            if (timingChanged && previous?.undoDurationTaskId === value.id)
              delete previous.undoDurationTaskId;
            const revise =
              task &&
              (timingChanged || task.priority !== value.priority || task.dueAt !== value.dueAt);
            if (task) Object.assign(task, value);
            else plan.tasks.push({ ...value, status: 'open' });
            const saved = task ?? plan.tasks.at(-1)!;
            if (command.projectId !== undefined) {
              if (command.projectId) saved.projectId = command.projectId;
              else delete saved.projectId;
            }
            if (command.dependsOn !== undefined) {
              if (command.dependsOn.length) saved.dependsOn = command.dependsOn.toSorted();
              else delete saved.dependsOn;
            }
            if (
              timingChanged &&
              plan.assignments.some((a) => a.taskId === value.id && a.sharePercent !== undefined)
            ) {
              const affected = new Set([value.id]);
              for (let changed = true; changed;) {
                changed = false;
                for (const other of plan.tasks)
                  if (!affected.has(other.id) && other.dependsOn?.some((id) => affected.has(id))) {
                    affected.add(other.id);
                    changed = true;
                  }
              }
              if (
                plan.assignments.some(
                  (a) => affected.has(a.taskId) && (a.state === 'confirmed' || a.isLocked),
                )
              )
                throw new PlanningError(
                  409,
                  'Die Änderung betrifft bestätigte oder fixierte Nachfolger. Bitte zuerst deren Planung anpassen.',
                );
              plan.assignments = plan.assignments.filter((a) => !affected.has(a.taskId));
              plan.unplanned = [
                ...plan.unplanned.filter((u) => !affected.has(u.taskId)),
                ...[...affected].toSorted().map((taskId) => ({
                  taskId,
                  reason:
                    'Aufwand oder Vorgänger geändert. Bitte den Planungsvorschlag neu erstellen.',
                })),
              ];
            }
            const group = plan.assignments.filter((item) => item.taskId === value.id);
            for (const entry of group) {
              entry.alternative = null;
              delete entry.alternativeSlots;
            }
            const assignment = group[0];
            if (assignment && revise) {
              if (timingChanged) {
                assignment.endAt = requireScheduledEnd(assignment.startAt, value.durationMinutes);
                assignment.alternative = null;
                assertProjectRule(projectIssue(plan, value.id, assignment));
              }
              if (assignment.state === 'proposed')
                for (const part of group)
                  part.reason = proposalReason(
                    value,
                    group.reduce((end, a) => (a.endAt > end ? a.endAt : end), assignment.endAt),
                    assignment.isManual ? 'manual' : 'revised',
                  );
            }
            break;
          }
          case 'setStatus': {
            const task = findTask(plan, command.taskId);
            const assignments = plan.assignments.filter((item) => item.taskId === task.id);
            if (!assignments.length || assignments.some((item) => item.state !== 'confirmed'))
              throw new PlanningError(409);
            assertProjectRule(projectStatusIssue(plan, task.id));
            if (
              (command.status === 'in_progress' &&
                !['scheduled', 'in_progress'].includes(task.status)) ||
              (command.status === 'done' &&
                !['scheduled', 'in_progress', 'done'].includes(task.status))
            ) {
              throw new PlanningError(409);
            }
            task.status = command.status;
            break;
          }
          case 'setUpWorkweek':
          case 'saveRule': {
            findPerson(plan, command.personId);
            assertWindow(command.startTime, command.endTime);
            if (
              command.type === 'setUpWorkweek' &&
              plan.rules.some((rule) => rule.personId === command.personId)
            )
              throw new PlanningError(409);
            const weekdays = command.type === 'saveRule' ? [command.weekday] : [1, 2, 3, 4, 5];
            plan.rules = plan.rules.filter(
              (rule) => rule.personId !== command.personId || !weekdays.includes(rule.weekday),
            );
            for (const weekday of weekdays) {
              plan.rules.push({
                personId: command.personId,
                weekday,
                startTime: command.startTime,
                endTime: command.endTime,
              });
            }
            break;
          }
          case 'saveWorkweek': {
            findPerson(plan, command.personId);
            if (new Set(command.days.map((day) => day.weekday)).size !== command.days.length)
              throw new PlanningError(400);
            for (const { startTime, endTime } of command.days) assertWindow(startTime, endTime);
            plan.rules = [
              ...plan.rules.filter((rule) => rule.personId !== command.personId),
              ...command.days.map((day) => ({ ...day, personId: command.personId })),
            ];
            break;
          }
          case 'saveException': {
            findPerson(plan, command.personId);
            assertWindow(command.startTime, command.endTime);
            const dates = exceptionDates(command.date, command.repeat);
            if (!dates) throw new PlanningError(400, exceptionRangeMessage);
            const problem = exceptionDateProblem(plan, command, dates);
            if (problem) throw new PlanningError(409, problem);
            if (command.replaceExisting)
              plan.exceptions = plan.exceptions.filter(
                (item) => item.personId !== command.personId || item.date !== command.date,
              );
            plan.exceptions.push(
              ...dates.map((date) => ({
                personId: command.personId,
                date,
                startTime: command.startTime,
                endTime: command.endTime,
              })),
            );
            break;
          }
          case 'clearException':
            findPerson(plan, command.personId);
            plan.exceptions = plan.exceptions.filter(
              (item) => item.personId !== command.personId || item.date !== command.date,
            );
            break;
          case 'generate': {
            // Drafts replace only drafts; confirmed and locked assignments remain intact.
            const proposal = generateScheduleProposal(plan, command.startDate, berlinNow(now()));
            plan.assignments = [...retainedAssignments(plan), ...proposal.assignments];
            plan.unplanned = proposal.unplanned;
            break;
          }
          case 'accept': {
            if (!plan.assignments.some((item) => item.state === 'proposed'))
              throw new PlanningError(409);
            previous = snapshot(plan);
            const automaticPlan = automaticApprovalPlan(plan);
            for (const item of automaticPlan.assignments) {
              if (item.state === 'proposed')
                assertProjectRule(proposalProblem(automaticPlan, item, item));
            }
            for (const item of plan.assignments) {
              item.state = 'confirmed';
              item.alternative = null;
              delete item.alternativeSlots;
            }
            plan.unplanned = [];
            break;
          }
          case 'discard':
            plan.assignments = plan.assignments.filter((item) => item.state === 'confirmed');
            plan.unplanned = [];
            break;
          case 'schedule': {
            const task = assertEditable(plan, command.taskId);
            assertProjectRule(manualScheduleIssue(plan, command));
            const existing = plan.assignments.filter((item) => item.taskId === task.id);
            const placements = command.placements.toSorted(
              (a, b) => a.startAt.localeCompare(b.startAt) || a.personId.localeCompare(b.personId),
            );
            if (
              task.durationMinutes === command.durationMinutes &&
              existing.length === placements.length &&
              placements.every((slot) =>
                existing.some(
                  (item) =>
                    sameSlot(item, slot) &&
                    (item.sharePercent ?? 100) === slot.sharePercent &&
                    item.isLocked === (slot.isLocked ?? command.isLocked),
                ),
              )
            )
              return null;
            const state = existing[0]?.state ?? 'confirmed';
            if (state === 'confirmed') {
              previous = snapshot(plan);
              if (task.durationMinutes !== command.durationMinutes)
                previous.undoDurationTaskId = task.id;
            }
            task.durationMinutes = command.durationMinutes;
            plan.assignments = plan.assignments.filter((item) => item.taskId !== task.id);
            plan.assignments.push(
              ...placements.map((slot) => ({
                ...slot,
                sharePercent: placements.length > 1 ? slot.sharePercent : undefined,
                taskId: task.id,
                state,
                isLocked: slot.isLocked ?? command.isLocked,
                isManual: true,
                reason: manualReason,
                alternative: null,
              })),
            );
            plan.unplanned = plan.unplanned.filter((item) => item.taskId !== task.id);
            break;
          }
          case 'distribute': {
            const task = assertEditable(plan, command.taskId);
            for (const share of command.shares) {
              findPerson(plan, share.personId);
            }
            const { slots, error } = previewDistribution(
              plan,
              task.id,
              command.startDate,
              command.shares,
            );
            if (error) throw new PlanningError(409, error);
            const existing = plan.assignments.filter((item) => item.taskId === task.id);
            if (
              existing.length === slots.length &&
              slots.every(
                (slot, index) =>
                  sameSlot(existing[index]!, slot) &&
                  existing[index]!.sharePercent === slot.sharePercent &&
                  existing[index]!.isLocked === command.isLocked,
              )
            )
              return null;
            previous = snapshot(plan);
            plan.assignments = plan.assignments.filter((item) => item.taskId !== task.id);
            for (const slot of slots) {
              plan.assignments.push({
                ...slot,
                taskId: task.id,
                state: 'confirmed',
                isLocked: command.isLocked,
                isManual: true,
                reason: 'Auf freie Arbeitszeit verteilt.',
                alternative: null,
              });
            }
            plan.unplanned = plan.unplanned.filter((item) => item.taskId !== task.id);
            break;
          }
          case 'move': {
            const task = assertEditable(plan, command.taskId);
            findPerson(plan, command.personId);
            const taskAssignments = plan.assignments.filter((item) => item.taskId === task.id);
            const from = command.from;
            if (
              command.replaceDistribution &&
              (from || !taskAssignments.some((item) => item.sharePercent !== undefined))
            )
              throw new PlanningError(409);
            const existing = command.replaceDistribution
              ? undefined
              : from
                ? taskAssignments.find((item) => sameSlot(item, from))
                : taskAssignments[0];
            if ((from && !existing) || (!from && existing?.sharePercent !== undefined))
              throw new PlanningError(409);
            if (existing?.sharePercent !== undefined) {
              const duration = minutesBetween(existing.startAt, existing.endAt);
              const endAt = requireScheduledEnd(command.startAt, duration);
              if (command.endAt !== undefined && command.endAt !== endAt)
                throw new PlanningError(400);
              const { personId, startAt, isLocked } = command;
              if (
                sameSlot(existing, { personId, startAt, endAt }) &&
                existing.isLocked === isLocked
              )
                return null;
              const siblings = taskAssignments.filter((item) => item !== existing);
              assertProjectRule(segmentMoveIssue(siblings, existing, { personId, startAt, endAt }));
              if (existing.state === 'confirmed') previous = snapshot(plan);
              for (const part of taskAssignments) {
                part.alternative = null;
                delete part.alternativeSlots;
              }
              Object.assign(existing, {
                personId,
                startAt,
                endAt,
                isLocked,
                reason: manualReason,
                isManual: true,
              });
              break;
            }
            const durationMinutes =
              command.endAt === undefined
                ? task.durationMinutes
                : minutesBetween(command.startAt, command.endAt);
            const durationChanged = durationMinutes !== task.durationMinutes;
            if (
              existing &&
              existing.personId === command.personId &&
              existing.startAt === command.startAt &&
              existing.isLocked === command.isLocked &&
              (command.endAt === undefined ||
                (existing.endAt === command.endAt && !durationChanged))
            )
              return null;
            const endAt = requireScheduledEnd(command.startAt, durationMinutes);
            if (command.endAt !== undefined && command.endAt !== endAt)
              throw new PlanningError(400);
            assertProjectRule(projectIssue(plan, task.id, { ...command, endAt }));
            const state = existing?.state ?? 'confirmed';
            if (state === 'confirmed') {
              previous = snapshot(plan);
              if (durationChanged) previous.undoDurationTaskId = task.id;
            }
            task.durationMinutes = durationMinutes;
            plan.assignments = plan.assignments.filter((item) => item.taskId !== task.id);
            plan.assignments.push({
              taskId: task.id,
              personId: command.personId,
              startAt: command.startAt,
              endAt,
              state,
              isLocked: command.isLocked,
              isManual: true,
              reason: state === 'proposed' ? proposalReason(task, endAt, 'manual') : manualReason,
              alternative: null,
            });
            plan.unplanned = plan.unplanned.filter((item) => item.taskId !== task.id);
            break;
          }
          case 'backlog': {
            assertEditable(plan, command.taskId);
            const confirmed = plan.assignments.find(
              (item) => item.taskId === command.taskId && item.state === 'confirmed',
            );
            if (confirmed) previous = snapshot(plan);
            plan.assignments = plan.assignments.filter((item) => item.taskId !== command.taskId);
            plan.unplanned = plan.unplanned.filter((item) => item.taskId !== command.taskId);
            break;
          }
          case 'alternative': {
            const task = assertEditable(plan, command.taskId);
            const group = plan.assignments.filter((item) => item.taskId === command.taskId);
            const item = group[0];
            const slots = taskAlternative(plan, task.id);
            if (!item || group.some((a) => a.state !== 'proposed' || a.isLocked) || !slots.length)
              throw new PlanningError(409);
            const candidate = alternativePlan(plan, task.id);
            const replacement = candidate.assignments.filter((a) => a.taskId === task.id);
            for (const part of replacement)
              assertProjectRule(proposalProblem(candidate, part, part, berlinNow(now())));
            const oldEnd = group.reduce((end, a) => (a.endAt > end ? a.endAt : end), item.endAt);
            const reason = alternativeConsequence(oldEnd, slots, task.dueAt);
            for (const part of replacement) Object.assign(part, { reason, isManual: false });
            plan.assignments = candidate.assignments;
            break;
          }
          case 'restore': {
            if (!previous) throw new PlanningError(409);
            const result = previewRestore(plan, previous);
            if (!result.assignments) {
              assertProjectRule(result.issue);
              throw new PlanningError(409);
            }
            if (result.durationTask)
              findTask(plan, result.durationTask.id).durationMinutes =
                result.durationTask.durationMinutes;
            plan.assignments = result.assignments;
            plan.unplanned = [];
            previous = null;
            break;
          }
        }
        if (['savePerson', 'saveProject', 'saveTask'].includes(command.type))
          assertProjectRule(projectDefinitionIssue(plan));
        assertProjectRule(projectPlanIssue(plan));
        if (!['generate', 'alternative'].includes(command.type))
          for (const item of plan.assignments) delete item.alternativeSlots;
        for (const item of plan.assignments) {
          if (item.alternative && projectIssue(plan, item.taskId, item.alternative))
            item.alternative = null;
        }
        syncStatuses(plan);
        return { plan, previous };
      });
    },
  };
}
