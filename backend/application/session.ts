import { randomBytes } from 'node:crypto';
import type { Login, SessionUser } from '../../shared/session.ts';
import type { Directory } from './directory.ts';

const demoPassword = 'Werkstatt-27!';
export const sessionLifetimeSeconds = 8 * 60 * 60;

type Session = {
  customerId: string;
  identity: { personId: string } | { username: 'leser' };
  expiresAt: number;
};

export function sessions(directory: Directory) {
  const active = new Map<string, Session>();

  function revoke(token: string | undefined) {
    if (token) active.delete(token);
  }

  return {
    revoke,
    async signIn({ customerId, username, password }: Login, previous: string | undefined) {
      if (password !== demoPassword) return null;
      const user = await directory.user(customerId, { username });
      if (!user) return null;

      const now = Date.now();
      for (const [token, session] of active) {
        if (session.expiresAt <= now) active.delete(token);
      }
      revoke(previous);
      if (active.size >= 512) revoke(active.keys().next().value);
      const token = randomBytes(32).toString('base64url');
      active.set(token, {
        customerId: user.customer.id,
        identity: user.role === 'reader' ? { username: 'leser' } : { personId: user.id },
        expiresAt: now + sessionLifetimeSeconds * 1000,
      });
      return { user, token };
    },
    async read(token: string | undefined): Promise<SessionUser | null> {
      if (!token) return null;
      const session = active.get(token);
      if (!session) return null;
      if (session.expiresAt <= Date.now()) {
        revoke(token);
        return null;
      }
      const user = await directory.user(session.customerId, session.identity);
      // A lookup can overlap logout or expiry.
      if (active.get(token) !== session) return null;
      if (!user || session.expiresAt <= Date.now()) {
        revoke(token);
        return null;
      }
      return user;
    },
  };
}

export type Sessions = ReturnType<typeof sessions>;
