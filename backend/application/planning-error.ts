export class PlanningError extends Error {
  readonly status: 400 | 403 | 404 | 409;
  readonly publicMessage?: string;

  constructor(status: 400 | 403 | 404 | 409, publicMessage?: string) {
    super('Planning request rejected');
    this.status = status;
    this.publicMessage = publicMessage;
  }
}
