import { useId, useLayoutEffect, useRef } from 'react';
import { Modal } from './Modal.tsx';
import { placementDate } from './placement.ts';

export function DropConfirmation({
  title,
  person,
  startAt,
  endAt,
  warnings,
  cancel,
  confirm,
  automatic,
  placements,
}: {
  title: string;
  person: string;
  startAt: string;
  endAt: string;
  warnings: string[];
  cancel: () => void;
  confirm?: (() => void) | undefined;
  automatic?: boolean;
  placements?: { personName: string; startAt: string; endAt: string }[];
}) {
  const descriptionId = useId();
  const cancelButton = useRef<HTMLButtonElement>(null);
  const confirmed = useRef(false);
  useLayoutEffect(() => cancelButton.current?.focus(), []);
  return (
    <Modal
      title={
        automatic
          ? confirm
            ? 'Automatische Aufteilung prüfen'
            : 'Aufteilung nicht möglich'
          : confirm
            ? 'Konflikte beim Verschieben'
            : 'Verschieben nicht möglich'
      }
      descriptionId={descriptionId}
      close={cancel}
      className="timeline-drop-confirmation"
    >
      <div id={descriptionId}>
        <p>
          <strong>{title}</strong> · {person}
          {!placements && (
            <>
              {' '}
              <br />
              <time dateTime={startAt}>
                {placementDate(startAt)} {startAt.slice(11)}
              </time>
              {' – '}
              <time dateTime={endAt}>
                {startAt.slice(0, 10) !== endAt.slice(0, 10) && `${placementDate(endAt)} `}
                {endAt.slice(11)} Uhr
              </time>
            </>
          )}
        </p>
        {placements && (
          <>
            <p>
              Die Aufgabe wird auf freie Arbeitszeiten verteilt. Nächte und arbeitsfreie Zeiten
              bleiben frei.
            </p>
            <ul>
              {placements.map((slot, i) => (
                <li key={i}>
                  {slot.personName}: {placementDate(slot.startAt)}, {slot.startAt.slice(11)} –{' '}
                  {placementDate(slot.endAt)}, {slot.endAt.slice(11)} Uhr
                </li>
              ))}
            </ul>
          </>
        )}
        <ul>
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </div>
      <div className="dialog-actions">
        <button type="button" className="plain" onClick={cancel} ref={cancelButton}>
          Abbrechen
        </button>
        {confirm && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (confirmed.current) return;
              confirmed.current = true;
              confirm();
            }}
          >
            {automatic ? 'Aufteilung übernehmen' : 'Trotzdem speichern'}
          </button>
        )}
      </div>
    </Modal>
  );
}
