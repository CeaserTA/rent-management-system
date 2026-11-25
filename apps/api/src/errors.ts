import { HttpException } from '@nestjs/common';
export class Problem extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
  ) {
    super({ code, message }, status);
  }
}
export const bad = (message = 'Malformed request.') => new Problem(400, 'INVALID_REQUEST', message);
export const unauthorized = () => new Problem(401, 'UNAUTHENTICATED', 'Sign in again to continue.');
export const denied = () => new Problem(403, 'FORBIDDEN', 'This action is not permitted.');
export const missing = () => new Problem(404, 'NOT_FOUND', 'Record not found.');
export const conflict = (message: string) => new Problem(409, 'CONFLICT', message);
export const dependency = (message = 'A required service is unavailable.') =>
  new Problem(503, 'DEPENDENCY_UNAVAILABLE', message);
