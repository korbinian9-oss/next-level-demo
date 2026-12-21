import { useLayoutEffect, useRef, type ReactNode, type KeyboardEvent } from 'react';

// A native modal skips the page behind it, but Tab can still leave for the browser toolbar.
export function keepDialogFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (
    event.key !== 'Tab' ||
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const controls = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      'button:enabled, input:enabled, select:enabled, textarea:enabled, summary',
    ),
  ).filter((control) => control.tabIndex >= 0 && control.getClientRects().length > 0);
  const first = controls[0];
  const last = controls.at(-1);
  if (event.target !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  // A read-only profile may have only a close button. Refocusing it does not scroll.
  if (first === last) first?.scrollIntoView({ block: 'nearest' });
  else (event.shiftKey ? last : first)?.focus();
}

export function Modal({
  title,
  descriptionId,
  children,
  close,
  pending = false,
  className,
}: {
  title: string;
  descriptionId?: string;
  children: ReactNode;
  close: () => void;
  pending?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const target = ref.current!;
    target.showModal();
    return () => target.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onKeyDown={keepDialogFocus}
      className={className}
      aria-label={title}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!pending) close();
      }}
    >
      <div className="section-heading">
        <h2>{title}</h2>
        <button
          type="button"
          className="plain close"
          aria-label="Dialog schließen"
          disabled={pending}
          onClick={close}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
