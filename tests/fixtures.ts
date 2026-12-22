import { demoPersonId, demoScenarios } from '../database/scenarios.ts';
import type { Plan } from '../shared/planning.ts';
export const monday = '2027-01-11';
export const now = monday + 'T07:00';
const names = [
  'Mara Feld',
  'Lea Sommer',
  'Aylin Kaya',
  'Timo Brandt',
  'Sofia Albrecht',
  'Deniz Öztürk',
  'Katrin Vogt',
  'Jan Reuter',
  'Nina Hartmann',
  'Paul Krüger',
  'Sandra Mai',
  'Tom Weber',
];
export function demos(): Plan[] {
  return demoScenarios(new Date('2027-01-11T06:00:00Z')).map((s, i) => {
    const manager = [1, 8, 9][i]!;
    return {
      revision: 0,
      canRestore: false,
      people: [manager, ...s.project.memberIds.map((id) => Number(id.slice(-12)))].map((n) => ({
        id: demoPersonId(n),
        displayName: names[n - 1]!,
        role: n === manager ? ('project_manager' as const) : ('team_member' as const),
        capacityMinutes: n === 2 ? 240 : 480,
      })),
      projects: [s.project],
      tasks: s.tasks,
      rules: s.rules,
      exceptions: s.exceptions,
      assignments: [],
      unplanned: [],
    };
  });
}
export function small(durations: number[] = [60]): Plan {
  const plan = demos()[0]!;
  plan.tasks = durations.map((durationMinutes, i) => ({
    ...plan.tasks[i]!,
    id: plan.tasks[i]!.id,
    durationMinutes,
    dependsOn: undefined,
    projectId: undefined,
    dueAt: monday + 'T17:00',
    priority: 'medium',
  }));
  plan.projects = [];
  plan.people = plan.people.slice(1, 2);
  plan.people[0]!.capacityMinutes = 480;
  plan.rules = [{ personId: plan.people[0]!.id, weekday: 1, startTime: '09:00', endTime: '17:00' }];
  return plan;
}
