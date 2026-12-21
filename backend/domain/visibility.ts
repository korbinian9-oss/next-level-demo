import type { Plan } from '../../shared/planning.ts';
import type { SessionUser } from '../../shared/session.ts';

// Filter the response only. Authorization, revision checks, workload and writes
// always run against the complete company inside the planning transaction.
export function visiblePlan(plan: Plan, user: SessionUser): Plan {
  if (user.role !== 'team_member') return plan;
  const projects = (plan.projects ?? []).filter((project) => project.memberIds.includes(user.id));
  const projectIds = new Set(projects.map((project) => project.id));
  const peers = new Set([user.id, ...projects.flatMap((project) => project.memberIds)]);
  const own = new Set(
    plan.assignments.filter((item) => item.personId === user.id).map((item) => item.taskId),
  );
  const tasks = plan.tasks.filter((task) =>
    task.projectId ? projectIds.has(task.projectId) : own.has(task.id),
  );
  const ids = new Set(tasks.map((task) => task.id));
  const assignments = plan.assignments
    .filter((item) => ids.has(item.taskId) && peers.has(item.personId))
    .map((item) => ({ ...item, alternative: null, reason: '' }));
  return {
    revision: plan.revision,
    canRestore: false,
    projects,
    tasks,
    assignments,
    people: plan.people.filter((person) => peers.has(person.id)),
    rules: plan.rules.filter((rule) => peers.has(rule.personId)),
    exceptions: plan.exceptions.filter((item) => peers.has(item.personId)),
    unplanned: [],
  };
}
