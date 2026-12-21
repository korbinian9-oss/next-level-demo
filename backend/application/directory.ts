import type { Customer, Person } from '../../shared/directory.ts';
import type { SessionUser } from '../../shared/session.ts';

export interface Directory {
  customers(): Promise<Customer[]>;
  peopleFor(customerId: string): Promise<Person[] | null>;
  user(
    customerId: string,
    identity: { personId: string } | { username: string },
  ): Promise<SessionUser | null>;
  checkReady(): Promise<void>;
}

export class CustomerNotFound extends Error {}
export class DatabaseUnavailable extends Error {}

export async function listPeople(directory: Directory, customerId: string) {
  const people = await directory.peopleFor(customerId);
  if (people === null) throw new CustomerNotFound();
  return people;
}
