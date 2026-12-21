import { useId, useRef } from 'react';
import { inspectWorkday } from '../backend/domain/planner.ts';
import type { Plan } from '../shared/planning.ts';
import type { Editor } from './Editors.tsx';
import { keepDialogFocus } from './Modal.tsx';
import { weekdays } from './AvailabilityFields.tsx';
import { managerLabel, usePersonLogin } from './Account.tsx';
import { dateLabel, initials, personLabel, weekdayFormat } from './format.ts';
import './team.css';
import { Icon } from './Icon.tsx';

function hoursLabel(minutes: number, compact = false): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (compact) {
    if (!remainder) return `${hours}\u202fh`;
    return (hours ? `${hours}\u202fh ` : '') + `${remainder}\u202fmin`;
  }
  if (!remainder) return `${hours} Std.`;
  if (!hours) return `${remainder} Min.`;
  return `${hours} Std. ${remainder} Min.`;
}

function Hours({ planned, available }: { planned: number; available: number }) {
  return (
    <>
      <span aria-hidden="true">
        {hoursLabel(planned, true)} / {hoursLabel(available, true)}
      </span>
      <span className="visually-hidden">
        {hoursLabel(planned)} von {hoursLabel(available)} eingeplant
      </span>
    </>
  );
}

export function hasTeamMembers(plan: Plan) {
  return plan.people.length > 0;
}

export function FirstMember({ add }: { add?: () => void }) {
  return (
    <div className="first-member">
      <p>Für die Planung fehlt ein Teammitglied.</p>
      {add && (
        <button type="button" onClick={add}>
          Teammitglied hinzufügen
        </button>
      )}
    </div>
  );
}

export function TeamMember({
  plan,
  person,
  dates,
  manager,
  actorId,
  edit,
}: {
  plan: Plan;
  person: Plan['people'][number];
  dates: string[];
  manager: boolean;
  actorId: string | undefined;
  edit: (editor: Editor) => void;
}) {
  const details = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const detailsId = useId();
  const titleId = useId();
  const { username, loadLogin } = usePersonLogin(person.id);
  const name = personLabel(plan.people, person.id);
  const teamMember = person.role === 'team_member';
  const roleLabel = teamMember ? 'Teammitglied' : managerLabel(person.id);
  const canEditAvailability = manager || actorId === person.id;
  const workload = dates.map((date) => {
    const { plannedMinutes, availableMinutes } = inspectWorkday(plan, person, date);
    return { date, plannedMinutes, availableMinutes };
  });
  const overloads = workload.filter((day) => day.plannedMinutes > day.availableMinutes);
  const firstOverload = overloads[0];
  const overloadedDay = dates.length === 1 && overloads.length > 0;
  const affectedDays = overloads
    .map((day) => weekdayFormat.format(new Date(day.date + 'T12:00Z')))
    .join(', ');
  const availableMinutes = workload.reduce((total, day) => total + day.availableMinutes, 0);
  const plannedMinutes = workload.reduce((total, day) => total + day.plannedMinutes, 0);
  const shorterDays = workload.filter(
    (day) => day.availableMinutes > 0 && day.availableMinutes < person.capacityMinutes,
  );
  const rules = plan.rules
    .filter((rule) => rule.personId === person.id)
    .sort((a, b) => a.weekday - b.weekday);
  const fewerWorkdays = rules.length > 0 && rules.length < 5;
  const exceptions = plan.exceptions
    .filter((exception) => exception.personId === person.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  const missingHours = !rules.length && !exceptions.length && !plannedMinutes;
  const period = dates.length === 1 ? 'am Tag' : 'in der Woche';
  function closeDetails() {
    details.current?.close();
    trigger.current?.focus();
  }

  function openEditor(kind: 'person' | 'availability') {
    closeDetails();
    edit({ kind, id: person.id });
  }

  function hours(target: number | string, label: string) {
    if (!canEditAvailability) return label;
    const when =
      typeof target === 'number' ? weekdays[target - 1] : target.split('-').reverse().join('.');
    return (
      <button
        type="button"
        className="plain edit-hours"
        aria-label={`${when}, ${label} bearbeiten`}
        onClick={() => {
          closeDetails();
          const selection = typeof target === 'number' ? { weekday: target } : { date: target };
          edit({ kind: 'availability', id: person.id, ...selection });
        }}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="team-member">
      <div className="team-member-profile">
        <span className="team-member-avatar" aria-hidden="true" title={roleLabel}>
          {teamMember ? initials(person.displayName) : <Icon name="spark" />}
        </span>
        <div className="team-member-identity">
          <button
            type="button"
            className="team-member-name"
            title={name}
            data-record={'people-' + person.id}
            ref={trigger}
            aria-haspopup="dialog"
            aria-controls={detailsId}
            onClick={() => {
              details.current?.showModal();
              if (manager) void loadLogin();
            }}
          >
            {name}
          </button>
          <div className="team-member-role">
            <span>{roleLabel}</span>
            <span>{hoursLabel(person.capacityMinutes)} pro Tag</span>
          </div>
        </div>
      </div>
      {missingHours && (
        <div className="team-member-workload">
          {canEditAvailability ? (
            <button
              type="button"
              className="plain setup-hours"
              aria-label={'Arbeitszeit einrichten für ' + name}
              onClick={() => edit({ kind: 'availability', id: person.id, weekday: 1 })}
            >
              Arbeitszeit einrichten
            </button>
          ) : (
            'Keine Arbeitszeit hinterlegt'
          )}
        </div>
      )}
      {!missingHours && (
        <div className="team-member-workload">
          <span className={`team-member-load${overloadedDay ? ' team-member-overloaded' : ''}`}>
            {overloadedDay && <strong>Überlastet</strong>}
            <Hours planned={plannedMinutes} available={availableMinutes} />
          </span>
          <span className="team-member-period">{period}</span>
          {person.capacityMinutes <= 240 && availableMinutes > 0 && (
            <span className="team-member-short-hours">
              Halbtags · max. {hoursLabel(person.capacityMinutes)} pro Tag
            </span>
          )}
          {dates.length === 1 && shorterDays.length > 0 && (
            <span className="team-member-short-hours">
              Verkürzt · {hoursLabel(availableMinutes)}
            </span>
          )}
          {dates.length > 1 && fewerWorkdays && (
            <span className="team-member-short-hours">
              {rules.length} {rules.length === 1 ? 'Arbeitstag' : 'Arbeitstage'} pro Woche
            </span>
          )}
          {dates.length > 1 && shorterDays.length > 0 && (
            <span className="team-member-short-hours" role="group" aria-label="Kürzere Arbeitstage">
              {shorterDays
                .map(
                  ({ date, availableMinutes }) =>
                    `${weekdayFormat.format(new Date(date + 'T12:00Z'))} ${hoursLabel(availableMinutes, true)}`,
                )
                .join(' · ')}
            </span>
          )}
          {dates.length > 1 && firstOverload && (
            <span className="team-member-load team-member-overloaded">
              <strong>Überlastet · {affectedDays}</strong>
              {overloads.length === 1 && (
                <Hours
                  planned={firstOverload.plannedMinutes}
                  available={firstOverload.availableMinutes}
                />
              )}
            </span>
          )}
        </div>
      )}
      <dialog
        ref={details}
        onKeyDown={keepDialogFocus}
        id={detailsId}
        className="team-member-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          closeDetails();
        }}
      >
        <div className="team-member-dialog-heading">
          <div>
            <h2 id={titleId}>{name}</h2>
            <p>
              {roleLabel} · {hoursLabel(person.capacityMinutes)} pro Tag
            </p>
            {manager && <p>Benutzername · {username}</p>}
          </div>
          <button type="button" aria-label="Personendetails schließen" onClick={closeDetails}>
            ×
          </button>
        </div>
        {(manager || canEditAvailability) && (
          <div className="team-member-dialog-actions">
            {manager && (
              <button
                type="button"
                aria-label={`${name} bearbeiten`}
                onClick={() => openEditor('person')}
              >
                Bearbeiten
              </button>
            )}
            {canEditAvailability && (
              <button
                type="button"
                aria-label={`Verfügbarkeit ${name}`}
                onClick={() => openEditor('availability')}
              >
                Verfügbarkeit
              </button>
            )}
          </div>
        )}
        {firstOverload && (
          <section>
            <h3>Überlastete Tage</h3>
            <dl className="team-member-hours">
              {overloads.map((day) => (
                <div key={day.date}>
                  <dt>
                    <time dateTime={day.date}>
                      {dateLabel(day.date)}
                      {day.date.slice(0, 4)}
                    </time>
                  </dt>
                  <dd>
                    {hoursLabel(day.plannedMinutes)} von {hoursLabel(day.availableMinutes)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section>
          <h3>Reguläre Arbeitszeiten</h3>
          {rules.length ? (
            <dl className="team-member-hours">
              {rules.map((rule) => (
                <div key={rule.weekday}>
                  <dt>{weekdays[rule.weekday - 1]}</dt>
                  <dd>{hours(rule.weekday, `${rule.startTime}–${rule.endTime} Uhr`)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>Keine regulären Arbeitszeiten.</p>
          )}
        </section>
        <section>
          <h3>Ausnahmen und Abwesenheiten</h3>
          {exceptions.length ? (
            <dl className="team-member-hours">
              {exceptions.map((exception) => (
                <div key={exception.date}>
                  <dt>
                    <time dateTime={exception.date}>
                      {dateLabel(exception.date)}
                      {exception.date.slice(0, 4)}
                    </time>
                  </dt>
                  <dd>
                    {hours(
                      exception.date,
                      exception.startTime && exception.endTime
                        ? `${exception.startTime}–${exception.endTime} Uhr`
                        : 'Abwesend',
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>Keine Ausnahmen oder Abwesenheiten.</p>
          )}
        </section>
      </dialog>
    </div>
  );
}
