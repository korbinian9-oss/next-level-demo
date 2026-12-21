import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { peopleList } from '../shared/directory.ts';
import type { SessionUser } from '../shared/session.ts';
import { initials } from './format.ts';
import './users.css';

export const AccountCompany = createContext<SessionUser | undefined>(undefined);

export function usePersonLogin(personId: string) {
  const account = useContext(AccountCompany);
  const [username, setUsername] = useState('');
  async function loadLogin() {
    if (!account) return;
    setUsername('Wird geladen …');
    try {
      const response = await fetch(`/api/v1/customers/${account.customer.id}/people`, {
        headers: { 'X-Active-User': account.id },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error();
      const person = peopleList.parse(await response.json()).find(({ id }) => id === personId);
      setUsername(person?.username ?? 'Nicht verfügbar');
    } catch {
      setUsername('Nicht verfügbar');
    }
  }
  return { username, loadLogin };
}

export function managerLabel(id: string) {
  return ['20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000009'].includes(
    id,
  )
    ? 'Projektmanagerin'
    : 'Projektmanager';
}

export function Account({
  user,
  disabled,
  onLogout,
  onDismiss,
}: {
  user: SessionUser;
  disabled: boolean;
  onLogout: () => void;
  onDismiss?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const logout = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const expanded = open && !disabled;
  const role =
    user.role === 'reader'
      ? 'Leser'
      : user.role === 'team_member'
        ? 'Teammitglied'
        : managerLabel(user.id);

  useEffect(() => {
    if (disabled) setOpen(false);
    if (!expanded) return;
    logout.current?.focus();
    function closeOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [expanded, disabled]);

  useEffect(() => {
    function openAccount(event: globalThis.KeyboardEvent) {
      if (
        event.altKey &&
        event.key.toLowerCase() === 'p' &&
        !disabled &&
        !document.querySelector(':modal')
      ) {
        event.preventDefault();
        trigger.current?.focus();
        setOpen(true);
      }
    }
    document.addEventListener('keydown', openAccount);
    return () => document.removeEventListener('keydown', openAccount);
  }, [disabled]);

  function closeToTrigger() {
    trigger.current?.focus();
    setOpen(false);
  }

  return (
    <div
      className="user-switcher"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!expanded || (event.key !== 'Escape' && !(event.key === 'Tab' && onDismiss))) return;
        event.preventDefault();
        event.stopPropagation();
        closeToTrigger();
        onDismiss?.();
      }}
    >
      <button
        type="button"
        className="user-switcher-trigger"
        ref={trigger}
        disabled={disabled}
        aria-label={`Aktives Profil · ${user.displayName} · ${role} · ${user.customer.name}`}
        aria-expanded={expanded}
        aria-controls={expanded ? panelId : undefined}
        aria-keyshortcuts="Alt+P"
        onClick={() => setOpen(!expanded)}
      >
        <span className="user-switcher-avatar" aria-hidden="true">
          {initials(user.displayName)}
        </span>
        <span className="user-switcher-details">
          <strong>{user.displayName}</strong>
          <span>
            {role}
            <span className="user-switcher-customer">
              <span aria-hidden="true"> · </span>
              {user.customer.name}
            </span>
          </span>
        </span>
        <span className="user-switcher-chevron" aria-hidden="true" />
      </button>
      {expanded && (
        <div className="user-switcher-list" id={panelId}>
          <button
            type="button"
            ref={logout}
            onClick={() => {
              closeToTrigger();
              onLogout();
            }}
          >
            Abmelden
          </button>
        </div>
      )}
    </div>
  );
}
