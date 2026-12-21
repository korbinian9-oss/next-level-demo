import type { Plan } from '../shared/planning.ts';
import { priorityLabel } from './format.ts';

export function Priority({ value }: { value: Plan['tasks'][number]['priority'] }) {
  const label = 'Priorität ' + priorityLabel[value];
  return (
    <span
      className={`task-badge priority-dot task-priority-${value}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
