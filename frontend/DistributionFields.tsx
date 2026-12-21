import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { previewDistribution } from '../backend/domain/distribution.ts';
import { deadlineNote, minutesBetween } from '../backend/domain/planner.ts';
import type { Assignment, Plan } from '../shared/planning.ts';
import { personLabel } from './format.ts';
import { InputField } from './InputField.tsx';
import { placementDate } from './placement.ts';

type ShareInput = { personId: string; percent: string };
type Preview = ReturnType<typeof previewDistribution>;

const hourFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const hours = (minutes: number) =>
  `${minutes % 3 ? '≈ ' : ''}${hourFormat.format(minutes / 60)} Std.`;

function equalShares(shares: ShareInput[]) {
  const base = Math.floor(100 / shares.length);
  const remainder = 100 % shares.length;
  return shares.map((share, index) => ({
    ...share,
    percent: String(base + Number(index < remainder)),
  }));
}

function balanceShares(shares: ShareInput[], editedIndex: number) {
  const values = shares.map((share) => Number(share.percent));
  if (values.some((value) => !Number.isInteger(value) || value < 1 || value > 100)) return shares;
  let delta = 100 - values.reduce((total, value) => total + value, 0);
  // Keep the edited value and adjust the other shares from the bottom up.
  for (let index = shares.length - 1; index >= 0 && delta !== 0; index--) {
    if (index === editedIndex) continue;
    const value = values[index]!;
    const adjustment = Math.max(1 - value, Math.min(100 - value, delta));
    values[index] = value + adjustment;
    delta -= adjustment;
  }
  return shares.map((share, index) => ({ ...share, percent: String(values[index]!) }));
}

export function DistributionFields({
  active,
  plan,
  task,
  team,
  distribution,
  assignment,
  today,
  isLocked,
  setLocked,
  onDirty,
  onDistributionBlocked,
}: {
  active: boolean;
  plan: Plan;
  task: Plan['tasks'][number];
  team: Plan['people'];
  distribution: Assignment[];
  assignment: Assignment | undefined;
  today: string;
  isLocked: boolean;
  setLocked: (value: boolean) => void;
  onDirty?: () => void;
  onDistributionBlocked: (blocked: boolean) => void;
}) {
  const feedbackId = useId();
  const addPerson = useRef<HTMLSelectElement>(null);
  const shareRows = useRef<HTMLUListElement>(null);
  const balanceControl = useRef<HTMLInputElement>(null);
  const addedOrRemovedLast = useRef<'added' | 'removed' | null>(null);
  const [startDate, setStartDate] = useState(() => {
    const first = distribution.map((item) => item.startAt).sort()[0] ?? assignment?.startAt;
    return first?.slice(0, 10) ?? today;
  });
  const [shares, setShares] = useState<ShareInput[]>(() => {
    const saved = new Map<string, ShareInput>();
    for (const item of distribution) {
      if (item.sharePercent !== undefined)
        saved.set(item.personId, { personId: item.personId, percent: String(item.sharePercent) });
    }
    if (saved.size) return [...saved.values()];
    const personId = team.find((person) => person.id === assignment?.personId)?.id ?? team[0]?.id;
    return personId ? [{ personId, percent: '100' }] : [];
  });
  const [autoBalance, setAutoBalance] = useState(true);
  useLayoutEffect(() => {
    if (addedOrRemovedLast.current === 'added')
      shareRows.current?.lastElementChild?.querySelector('input')?.focus();
    else if (addedOrRemovedLast.current === 'removed')
      (addPerson.current ?? balanceControl.current)?.focus();
    addedOrRemovedLast.current = null;
  }, [shares.length]);

  const numericShares = useMemo(
    () => shares.map(({ personId, percent }) => ({ personId, percent: Number(percent) })),
    [shares],
  );
  const preview = useMemo<Preview>(() => {
    if (!active) return { slots: [] };
    if (!team.length) return { slots: [], error: 'Hier stehen keine Teammitglieder zur Auswahl.' };
    if (!numericShares.length)
      return { slots: [], error: 'Bitte mindestens eine Person hinzufügen.' };
    if (numericShares.some((share) => !team.some((person) => person.id === share.personId)))
      return {
        slots: [],
        error: 'Bitte entferne Personen, die hier nicht mehr zur Auswahl stehen.',
      };
    return previewDistribution(plan, task.id, startDate, numericShares);
  }, [active, plan, task.id, team, startDate, numericShares]);

  const blocked = active && !preview.slots.length;
  useLayoutEffect(() => onDistributionBlocked(blocked), [blocked, onDistributionBlocked]);
  const total = numericShares.reduce((sum, share) => sum + share.percent, 0);
  const shareProblem = total !== 100 && startDate ? preview.error : undefined;
  const available = team.filter((person) => !shares.some((share) => share.personId === person.id));
  const canAdd = available.length > 0 && shares.length < 100;

  function changePercent(personId: string, percent: string) {
    const edited = shares.map((share) =>
      share.personId === personId ? { personId, percent } : share,
    );
    setShares(
      autoBalance
        ? balanceShares(
            edited,
            shares.findIndex((share) => share.personId === personId),
          )
        : edited,
    );
  }

  function changePeople(next: ShareInput[]) {
    setShares(autoBalance && next.length ? equalShares(next) : next);
  }

  function removePerson(personId: string, index: number) {
    const buttons = shareRows.current?.querySelectorAll<HTMLButtonElement>('button');
    // The focused remove button disappears. Move focus to the next surviving action.
    if (shares.length === 1) addedOrRemovedLast.current = 'removed';
    else (buttons?.[index + 1] ?? buttons?.[index - 1])?.focus();
    changePeople(shares.filter((share) => share.personId !== personId));
    onDirty?.();
  }

  return (
    <fieldset className="distribution-fields" hidden={!active} disabled={!active}>
      <p>
        <strong>{task.title}</strong> · {hours(task.durationMinutes)}
      </p>
      <div className="distribution-start">
        <InputField
          label="Startdatum"
          type="date"
          min="0001-01-01"
          max="9999-12-31"
          required
          value={startDate}
          aria-describedby={preview.error && !shareProblem ? feedbackId : undefined}
          onChange={(event) => setStartDate(event.target.value)}
        />
        {active && (
          <label className="check">
            <input
              type="checkbox"
              checked={isLocked}
              onChange={(event) => setLocked(event.target.checked)}
            />
            Zuweisung fixieren
          </label>
        )}
      </div>
      <fieldset className="distribution-people">
        <legend>Anteile in Prozent</legend>
        <ul className="distribution-shares" ref={shareRows}>
          {shares.map(({ personId, percent }, index) => {
            const name = personLabel(plan.people, personId);
            const eligible = team.some((person) => person.id === personId);
            return (
              <li className="distribution-share" key={personId}>
                <InputField
                  label={eligible ? name : `${name} · nicht auswählbar`}
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  inputMode="numeric"
                  required
                  disabled={!eligible}
                  problem={shareProblem}
                  aria-describedby={shareProblem ? feedbackId : undefined}
                  value={percent}
                  onChange={(event) => changePercent(personId, event.target.value)}
                />
                <button
                  type="button"
                  aria-label={`${name} entfernen`}
                  onClick={() => removePerson(personId, index)}
                >
                  Entfernen
                </button>
              </li>
            );
          })}
        </ul>
        {canAdd && (
          <label>
            Person hinzufügen
            <select
              ref={addPerson}
              aria-describedby={preview.error && !shares.length ? feedbackId : undefined}
              value=""
              onChange={(event) => {
                const personId = event.target.value;
                addedOrRemovedLast.current = 'added';
                changePeople([...shares, { personId, percent: shares.length ? '' : '100' }]);
              }}
            >
              <option value="" disabled>
                Person auswählen
              </option>
              {available.map(({ id }) => (
                <option key={id} value={id}>
                  {personLabel(plan.people, id)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="distribution-actions">
          <label className="check">
            <input
              ref={balanceControl}
              type="checkbox"
              checked={autoBalance}
              onChange={(event) => {
                const checked = event.target.checked;
                setAutoBalance(checked);
                if (checked) setShares(balanceShares(shares, -1));
              }}
            />
            Anteile automatisch ausgleichen
          </label>
          <button
            type="button"
            disabled={!shares.length}
            onClick={() => {
              setShares(equalShares(shares));
              onDirty?.();
            }}
          >
            Gleichmäßig verteilen
          </button>
        </div>
        <p>
          <strong>Summe {total} %</strong>
          {total !== 100 && ' · 100 % erforderlich'}
        </p>
      </fieldset>
      <div
        role="status"
        id={feedbackId}
        className={preview.error ? 'placement warning' : 'placement'}
      >
        {preview.error ??
          (preview.slots.length > 0 &&
            `${preview.slots.length} ${preview.slots.length === 1 ? 'Teiltermin' : 'Teiltermine'} in der Vorschau`)}
      </div>
      {preview.slots.length > 0 && (
        <>
          <DistributionPreview
            key={startDate}
            slots={preview.slots}
            plan={plan}
            dueAt={task.dueAt}
          />
          <input
            type="hidden"
            name="distribution"
            value={JSON.stringify({ startDate, shares: numericShares, isLocked })}
          />
        </>
      )}
    </fieldset>
  );
}

const previewPageSize = 12;

function DistributionPreview({
  slots,
  plan,
  dueAt,
}: {
  slots: Preview['slots'];
  plan: Plan;
  dueAt: string | null;
}) {
  const [position, setPosition] = useState(0);
  const pageCount = Math.ceil(slots.length / previewPageSize);
  const page = Math.min(position, pageCount - 1);
  const start = page * previewPageSize;
  const { totals, lastEnd } = useMemo(() => {
    const totals = new Map<string, { minutes: number; percent: number }>();
    let lastEnd = '';
    for (const { personId, startAt, endAt, sharePercent } of slots) {
      const minutes = (totals.get(personId)?.minutes ?? 0) + minutesBetween(startAt, endAt);
      totals.set(personId, { minutes, percent: sharePercent });
      if (endAt > lastEnd) lastEnd = endAt;
    }
    return { totals, lastEnd };
  }, [slots]);

  return (
    <section className="distribution-preview" aria-label="Verteilungsvorschau">
      <h3>Verteilungsvorschau</h3>
      <ul className="distribution-totals">
        {[...totals].map(([personId, { minutes, percent }]) => (
          <li key={personId}>
            <strong>{personLabel(plan.people, personId)}</strong> · {percent} % · {hours(minutes)}
          </li>
        ))}
      </ul>
      {dueAt && (
        <p className={lastEnd > dueAt ? 'placement warning' : 'placement'}>
          {deadlineNote(dueAt, lastEnd)}
        </p>
      )}
      {pageCount > 1 && (
        <label className="distribution-page">
          Teiltermine anzeigen
          <select value={page} onChange={(event) => setPosition(Number(event.target.value))}>
            {Array.from({ length: pageCount }, (_, index) => (
              <option key={index} value={index}>
                {index * previewPageSize + 1}–
                {Math.min((index + 1) * previewPageSize, slots.length)} von {slots.length}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className="distribution-slots">
        {slots.slice(start, start + previewPageSize).map(({ personId, startAt, endAt }) => (
          <li key={`${personId}/${startAt}`}>
            <strong>{personLabel(plan.people, personId)}</strong>
            <span className="distribution-slot-time">
              <time dateTime={startAt}>
                {placementDate(startAt)} · {startAt.slice(11)}
              </time>
              –<time dateTime={endAt}>{endAt.slice(11)} Uhr</time>
            </span>
            <span className="distribution-hours">{hours(minutesBetween(startAt, endAt))}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
