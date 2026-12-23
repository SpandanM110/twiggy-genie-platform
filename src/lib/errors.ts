export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code = "BAD_REQUEST",
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}

export function toErrorPayload(err: unknown): {
  status: number;
  body: { error: string; code: string; details?: Record<string, unknown> };
} {
  if (isAppError(err)) {
    return {
      status: err.statusCode,
      body: {
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      },
    };
  }
  if (err instanceof Error && err.name === "ZodError") {
    return {
      status: 400,
      body: {
        error: "Invalid request payload",
        code: "VALIDATION_ERROR",
      },
    };
  }
  console.error("Unhandled error:", err);
  return {
    status: 500,
    body: {
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    },
  };
}
