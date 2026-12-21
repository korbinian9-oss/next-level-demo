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
}: {
  title: string;
  person: string;
  startAt: string;
  endAt: string;
  warnings: string[];
  cancel: () => void;
  confirm?: (() => void) | undefined;
}) {
  const descriptionId = useId();
  const cancelButton = useRef<HTMLButtonElement>(null);
  const confirmed = useRef(false);
  useLayoutEffect(() => cancelButton.current?.focus(), []);
  return (
    <Modal
      title={confirm ? 'Konflikte beim Verschieben' : 'Verschieben nicht möglich'}
      descriptionId={descriptionId}
      close={cancel}
      className="timeline-drop-confirmation"
    >
      <div id={descriptionId}>
        <p>
          <strong>{title}</strong> · {person}
          <br />
          <time dateTime={startAt}>
            {placementDate(startAt)} {startAt.slice(11)}
          </time>
          {' – '}
          <time dateTime={endAt}>
            {startAt.slice(0, 10) !== endAt.slice(0, 10) && `${placementDate(endAt)} `}
            {endAt.slice(11)} Uhr
          </time>
        </p>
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
            Trotzdem speichern
          </button>
        )}
      </div>
    </Modal>
  );
}
