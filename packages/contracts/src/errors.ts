export const ERROR_CODES = [
  "invalid_input",
  "not_found",
  "conflict",
  "cancelled",
  "timeout",
  "unsupported",
  "browser",
  "storage",
  "internal",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class LagballError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LagballError";
    this.code = code;
  }
}
