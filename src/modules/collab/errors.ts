export type CollabErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'content_rejected'
  | 'invalid_credentials'
  | 'suspended'
  | 'removed'
  | 'internal_error';

export class CollabError extends Error {
  readonly code: CollabErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: CollabErrorCode, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'CollabError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  toApiError() {
    return {
      ok: false as const,
      code: this.code,
      error: this.message,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export const bad_request = (message: string) => new CollabError('bad_request', message, 400);
export const unauthorized = (message = 'Sign in to use collaboration features.') => new CollabError('unauthorized', message, 401);
export const forbidden = (message = 'You do not have access to this resource.') => new CollabError('forbidden', message, 403);
export const not_found = (what = 'Resource') => new CollabError('not_found', `${what} not found.`, 404);
export const conflict = (message: string, details?: Record<string, unknown>) => new CollabError('conflict', message, 409, details);

export const is_collab_error = (err: unknown): err is CollabError => err instanceof CollabError;
