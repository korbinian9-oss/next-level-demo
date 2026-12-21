import type { Plan } from '../shared/planning.ts';
import type { Editor } from './Editors.tsx';

// All records here come from the same parsed plan schema. Only compare the
// edited record, so a change elsewhere does not prevent a safe retry.
export function editorReview(
  editor: Editor,
  initial: Plan,
  current: Plan,
  changedRole: boolean,
  unconfirmedRevision: number | undefined,
) {
  if (changedRole)
    return 'Deine Rolle hat sich geändert. Die Eingaben bleiben hier zum Nachlesen erhalten.';
  if (unconfirmedRevision !== undefined && current.revision !== unconfirmedRevision)
    return 'Die Bestätigung fehlt und der Plan hat sich geändert. Prüfe den aktuellen Stand, bevor du die Änderung wiederholst.';
  if (initial.revision === current.revision) return;
  const changed = (select: (plan: Plan) => unknown) =>
    JSON.stringify(select(initial)) !== JSON.stringify(select(current));
  switch (editor.kind) {
    case 'restore':
      return 'Der Plan hat sich geändert. Prüfe vor dem Wiederherstellen den aktuellen Stand.';
    case 'person':
      if (editor.id && changed((plan) => plan.people.find((p) => p.id === editor.id)))
        return 'Die Person wurde inzwischen geändert. Prüfe den aktuellen Stand.';
      break;
    case 'availability':
      if (
        changed((plan) => plan.people.find((p) => p.id === editor.id)?.role) ||
        changed((plan) =>
          plan.rules
            .filter((rule) => rule.personId === editor.id)
            .sort((a, b) => a.weekday - b.weekday),
        ) ||
        changed((plan) =>
          plan.exceptions
            .filter((item) => item.personId === editor.id)
            .sort((a, b) => a.date.localeCompare(b.date)),
        )
      )
        return 'Die Verfügbarkeit oder die Teamrolle wurde inzwischen geändert. Prüfe den aktuellen Stand.';
      break;
    case 'move':
    case 'task':
      if (editor.id && changed((plan) => plan.tasks.find((t) => t.id === editor.id)))
        return 'Die Aufgabe wurde inzwischen geändert. Prüfe den aktuellen Stand.';
      if (
        editor.id &&
        changed((plan) =>
          plan.assignments
            .filter((a) => a.taskId === editor.id)
            .sort(
              (a, b) => a.startAt.localeCompare(b.startAt) || a.personId.localeCompare(b.personId),
            ),
        )
      )
        return 'Die Zuweisung wurde inzwischen geändert. Prüfe den aktuellen Stand.';
      break;
  }
}
