import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { sessionUser, type SessionUser } from '../shared/session.ts';
import './style.css';
import { Login, sessionPath } from './Login.tsx';
import { AccountCompany } from './Account.tsx';
import { Planning } from './Planning.tsx';

function App() {
  const [user, setUser] = useState<SessionUser | null>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const endSession = useCallback(() => setUser(null), []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    async function readSession() {
      try {
        const response = await fetch(sessionPath, { signal });
        if (!response.ok && response.status !== 401) throw new Error();
        const current = response.status === 401 ? null : sessionUser.parse(await response.json());
        if (!controller.signal.aborted) setUser(current);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void readSession();
    return () => controller.abort();
  }, [attempt]);

  if (error)
    return (
      <main className="load-state" role="alert">
        Sitzung konnte nicht geladen werden.{' '}
        <button
          autoFocus
          onClick={() => {
            setError(false);
            setAttempt((value) => value + 1);
          }}
        >
          Erneut versuchen
        </button>
      </main>
    );
  if (user === undefined)
    return (
      <main className="load-state" role="status">
        Sitzung wird geladen …
      </main>
    );
  if (user === null) return <Login onLogin={setUser} />;
  return (
    <AccountCompany value={user}>
      <Planning key={user.customer.id + '/' + user.id} user={user} onSessionEnd={endSession} />
    </AccountCompany>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
