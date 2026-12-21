import { useEffect, useRef, useState } from 'react';
import { plan as planSchema, type Plan, type Command, type Mutation } from '../shared/planning.ts';
import type { SessionUser } from '../shared/session.ts';

export function usePlan(user: SessionUser, onSessionEnd: () => void) {
  const [plan, setPlan] = useState<Plan>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [writeError, setWriteError] = useState('');
  const [unconfirmedRevision, setUnconfirmedRevision] = useState<number>();
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const saving = useRef<AbortController | null>(null);
  const path = `/api/v1/customers/${user.customer.id}/plan`;

  const ownPerson =
    user.role === 'reader' ? undefined : plan?.people.find(({ id }) => id === user.id);
  const activeUser = ownPerson
    ? { ...user, role: ownPerson.role, displayName: ownPerson.displayName }
    : user;

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    setLoading(true);
    setLoadError('');
    async function load() {
      try {
        const response = await fetch(path, { signal, headers: { 'X-Active-User': user.id } });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          onSessionEnd();
          return;
        }
        if (response.status === 403) setPlan(undefined);
        if (!response.ok) throw new Error();
        const next = planSchema.parse(await response.json());
        if (!controller.signal.aborted) setPlan(next);
      } catch {
        if (!controller.signal.aborted) setLoadError('Plan konnte nicht geladen werden.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => {
      controller.abort();
      saving.current?.abort();
    };
  }, [path, attempt, onSessionEnd, user.id]);

  function clearError() {
    setWriteError('');
    setUnconfirmedRevision(undefined);
  }
  function reload() {
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  async function submit(command: Command) {
    if (!plan || saving.current || loading || loadError || activeUser.role === 'reader')
      return false;
    const controller = new AbortController();
    saving.current = controller;
    setPending(true);
    clearError();
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Active-User': user.id },
        body: JSON.stringify({
          role: activeUser.role,
          actorId: user.id,
          revision: plan.revision,
          command,
        } satisfies Mutation),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      });
      if (controller.signal.aborted) return false;
      if (response.status === 401) {
        onSessionEnd();
        return false;
      }
      if (response.status >= 500) throw new Error();
      if (!response.ok) {
        const detail =
          response.status === 409
            ? (await response.json().catch(() => null))?.error?.message
            : undefined;
        if (controller.signal.aborted) return false;
        if ([403, 404, 409].includes(response.status)) reload();
        setWriteError(
          typeof detail === 'string' && !detail.startsWith('Der Plan wurde geändert')
            ? detail
            : response.status === 409
              ? 'Die Änderung wurde nicht gespeichert. Bitte den aktuellen Plan und die Eingaben prüfen.'
              : response.status === 403
                ? 'Diese Aktion ist mit der gewählten Rolle nicht erlaubt.'
                : 'Änderung nicht gespeichert. Bitte Eingaben und Verbindung prüfen.',
        );
        return false;
      }
      const next = planSchema.parse(await response.json());
      if (controller.signal.aborted) return false;
      setPlan(next);
      return next;
    } catch {
      if (!controller.signal.aborted) {
        setWriteError('Keine Bestätigung erhalten. Bitte den neu geladenen Plan prüfen.');
        setUnconfirmedRevision(plan.revision);
        reload();
      }
      return false;
    } finally {
      saving.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return {
    plan,
    activeUser,
    loading,
    pending,
    submit,
    reload,
    loadError,
    writeError,
    clearError,
    unconfirmedRevision,
  };
}
