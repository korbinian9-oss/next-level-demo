import { useEffect, useRef, useState, type FormEvent } from 'react';
import { customerList, type Customer } from '../shared/directory.ts';
import { sessionUser, type SessionUser } from '../shared/session.ts';
import './login.css';

export const sessionPath = '/api/v1/session';

export function Login({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const [customers, setCustomers] = useState<Customer[]>();
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (loginError) passwordInput.current?.focus();
  }, [loginError]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    async function load() {
      try {
        const response = await fetch('/api/v1/customers', { signal });
        if (!response.ok) throw new Error();
        const companies = customerList.parse(await response.json());
        if (!controller.signal.aborted) setCustomers(companies);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setLoginError('');
    try {
      const response = await fetch(sessionPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(fields)),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 401) {
        setLoginError('Firma, Benutzername oder Passwort sind ungültig.');
        return;
      }
      if (!response.ok) throw new Error();
      onLogin(sessionUser.parse(await response.json()));
    } catch {
      setLoginError('Anmeldung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand">
          <img src="/next-level.png" alt="" width="58" height="58" />
          <span>Next-Level</span>
        </div>
        <h1 id="login-title">Anmelden</h1>
        {loadError ? (
          <div className="login-message" role="alert">
            <p>Firmen konnten nicht geladen werden.</p>
            <button
              type="button"
              onClick={() => {
                setLoadError(false);
                setAttempt((value) => value + 1);
              }}
            >
              Erneut versuchen
            </button>
          </div>
        ) : customers === undefined ? (
          <p role="status">Firmen werden geladen …</p>
        ) : customers.length === 0 ? (
          <p role="status">Keine Firmen vorhanden.</p>
        ) : (
          <form onSubmit={signIn}>
            <fieldset disabled={busy}>
              <label>
                Firma
                <select name="customerId" required defaultValue="" autoFocus>
                  <option value="" disabled>
                    Firma auswählen
                  </option>
                  {customers.map(({ id, name }) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Benutzername
                <input
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  maxLength={100}
                />
              </label>
              <label>
                Passwort
                <input
                  name="password"
                  ref={passwordInput}
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={100}
                />
              </label>
              {loginError && (
                <p className="login-error" role="alert">
                  {loginError}
                </p>
              )}
              <button className="primary" type="submit">
                {busy ? 'Anmeldung läuft …' : 'Anmelden'}
              </button>
            </fieldset>
          </form>
        )}
      </section>
    </main>
  );
}
