import { date, type Command, type Plan } from './planning.ts';

type SaveException = Extract<Command, { type: 'saveException' }>;
const dayMs = 86_400_000;

export function weekday(value: string) {
  return new Date(value + 'T00:00Z').getUTCDay() || 7;
}

export function lastExceptionDate(value: string) {
  if (!date.safeParse(value).success) return undefined;
  const [year, month, day] = value.split('-');
  if (year === '9999') return '9999-12-31';
  const next = String(Number(year) + 1).padStart(4, '0') + '-' + month + '-';
  const anniversary = next + day;
  return date.safeParse(anniversary).success ? anniversary : next + '28';
}

export function exceptionDates(start: string, repeat: SaveException['repeat']) {
  const limit = lastExceptionDate(start);
  if (!limit) return null;
  if (!repeat) return [start];
  if (!date.safeParse(repeat.until).success || repeat.until < start || repeat.until > limit)
    return null;
  const dates: string[] = [];
  const end = Date.parse(repeat.until + 'T00:00Z');
  const step = repeat.intervalWeeks * 7 * dayMs;
  for (let time = Date.parse(start + 'T00:00Z'); time <= end; time += step)
    dates.push(new Date(time).toISOString().slice(0, 10));
  return dates;
}

export const localDate = (value: string) => value.split('-').reverse().join('.');

export function exceptionDateProblem(
  plan: Pick<Plan, 'rules' | 'exceptions'>,
  command: SaveException,
  dates: string[],
) {
  const existing = new Set(
    plan.exceptions.filter((item) => item.personId === command.personId).map((item) => item.date),
  );
  if (command.replaceExisting) {
    if (command.repeat) return 'Eine vorhandene Ausnahme kann nur einzeln bearbeitet werden.';
    if (!existing.has(command.date)) return 'Für den gewählten Tag gibt es keine Ausnahme mehr.';
    return '';
  }
  const collision = dates.find((day) => existing.has(day));
  if (collision)
    return `Am ${localDate(collision)} gibt es bereits eine Ausnahme. Bearbeite sie einzeln oder wähle einen anderen Zeitraum.`;
  const unavailable = dates.find(
    (day) =>
      !plan.rules.some(
        (rule) => rule.personId === command.personId && rule.weekday === weekday(day),
      ),
  );
  return unavailable
    ? `Am ${localDate(unavailable)} ist die Person nicht verfügbar. Für diesen Wochentag sind keine Arbeitszeiten eingerichtet.`
    : '';
}

export const exceptionRangeMessage =
  'Die Wiederholung muss am Startdatum oder danach enden und darf höchstens ein Jahr dauern.';
