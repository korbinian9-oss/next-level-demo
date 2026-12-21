import { useId, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';

function invalidMessage(field: HTMLInputElement) {
  switch (field.type) {
    case 'number':
      return `Bitte eine ganze Zahl von ${field.min} bis ${field.max} eingeben.`;
    case 'date':
      return 'Bitte ein gültiges Datum eingeben.';
    case 'datetime-local':
      return 'Bitte Datum und Uhrzeit vollständig eingeben.';
    case 'time':
      return 'Bitte eine gültige Uhrzeit eingeben.';
    default:
      return field.name === 'title'
        ? 'Bitte einen Aufgabentitel eingeben.'
        : 'Bitte einen Namen eingeben.';
  }
}

function revealField(input: HTMLInputElement) {
  const hint = input.getAttribute('aria-describedby');
  if (hint) document.getElementById(hint)?.scrollIntoView({ block: 'nearest' });
  input.closest('label')?.scrollIntoView({ block: 'nearest' });
}

type Props = ComponentPropsWithoutRef<'input'> & { label: string; problem?: string };

export function InputField({ label, problem = '', onChange, ...props }: Props) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const hint = props.disabled || problem ? '' : message;
  useLayoutEffect(() => {
    field.current?.setCustomValidity(problem);
  }, [problem]);
  useLayoutEffect(() => {
    const input = field.current;
    // A changed time or duration can add a warning below the focused input.
    if (input && input === document.activeElement && input.hasAttribute('aria-describedby'))
      revealField(input);
  });
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    // Some native time controls emit focus without the bubbling focusin event.
    const showHint = () => revealField(input);
    input.addEventListener('focus', showHint);
    return () => input.removeEventListener('focus', showHint);
  }, []);
  return (
    <label>
      <span id={id}>{label}</span>
      <input
        {...props}
        ref={field}
        aria-labelledby={id}
        aria-invalid={Boolean(hint || problem)}
        aria-describedby={hint ? id + '-error' : props['aria-describedby']}
        pattern={!props.type && props.required ? '.*\\S.*' : props.pattern}
        onInvalid={(event) => {
          event.preventDefault();
          const input = event.currentTarget;
          if (!input.validity.customError) setMessage(invalidMessage(input));
          if (input.form?.querySelector('input:invalid, select:invalid') === input) {
            input.focus();
            revealField(input);
          }
        }}
        onChange={(event) => {
          if (message && event.currentTarget.validity.valid) setMessage('');
          onChange?.(event);
        }}
      />
      {hint && (
        <span className="error" id={id + '-error'} role="alert">
          {hint}
        </span>
      )}
    </label>
  );
}
