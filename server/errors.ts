/**
 * A small HTTP error type used by the REST layer so handlers can `throw` and
 * let the router turn it into a clean JSON response.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, string>,
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(
  message: string,
  details?: Record<string, string>,
): HttpError {
  return new HttpError(400, "bad_request", message, details);
}

export function conflict(message: string, code = "conflict"): HttpError {
  return new HttpError(409, code, message);
}

export function forbidden(message: string): HttpError {
  return new HttpError(403, "forbidden", message);
}
