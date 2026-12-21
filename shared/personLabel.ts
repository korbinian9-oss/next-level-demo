import type { Person } from './directory.ts';

// A directory or plan response is an immutable snapshot. The same labels
// must be used for every row, filter and option, even in a filtered subset.
const labelsByTeam = new WeakMap<readonly Person[], Map<string, string>>();
export function personLabel(people: readonly Person[], id: string) {
  let labels = labelsByTeam.get(people);
  if (!labels) {
    labels = new Map<string, string>();
    const groups = new Map<string, Person[]>();
    const key = (name: string) =>
      name.trim().replace(/\s+/gu, ' ').normalize().toLocaleLowerCase('de');
    for (const person of people) {
      const name = key(person.displayName);
      const group = groups.get(name) ?? [];
      group.push(person);
      groups.set(name, group);
    }
    for (const group of groups.values()) {
      // Use the ID for a stable order across responses. Skip literal names like "Alex (1)".
      let number = 0;
      for (const person of group.sort((a, b) => a.id.localeCompare(b.id))) {
        let label = person.displayName;
        if (group.length > 1) {
          do {
            label = person.displayName + ' (' + ++number + ')';
          } while (groups.has(key(label)));
        }
        labels.set(person.id, label);
      }
    }
    labelsByTeam.set(people, labels);
  }
  return labels.get(id) ?? '';
}
