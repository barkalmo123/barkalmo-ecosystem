const STATUS = {
  INVALID: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  UNIQUE_VIOLATION: 409,
  CONFLICT: 409,
  QUOTA_EXCEEDED: 403,
  RATE_LIMITED: 429,
  DISK_FULL: 507,
  READ_ONLY: 503,
  LOCKED: 503,
  RECOVERY_FAILED: 500,
  LEGACY_DATA_DIR: 500,
  RESTORE_ERROR: 400,
  EMAIL_NOT_VERIFIED: 403,
  MEMORY_LOW: 503,
  AI_UNAVAILABLE: 502,
  AI_CONSENT_REQUIRED: 403,
  AI_DISABLED: 403
};

export class EngineError extends Error {
  constructor(message, code = "INVALID", details) {
    super(message);
    this.name = "EngineError";
    this.code = code;
    this.status = STATUS[code] ?? 500;
    if (details !== undefined) this.details = details;
  }
}

export const httpStatusFor = code => STATUS[code] ?? 500;
