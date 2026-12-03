import { z } from "zod";

type ErrorDetails = Array<{ field: string; message: string }>;

function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: ErrorDetails,
  extra?: Record<string, unknown>,
): Response {
  return Response.json(
    {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        ...extra,
      },
    },
    { status },
  );
}

export function validationErrorResponse(error: z.ZodError): Response {
  const details = error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "input",
    message: issue.message,
  }));

  return errorResponse(400, "validation_error", "Invalid input.", details);
}

export function validationFieldErrorResponse(field: string, message: string): Response {
  return errorResponse(400, "validation_error", "Invalid input.", [{ field, message }]);
}

export function invalidJsonResponse(): Response {
  return errorResponse(400, "invalid_json", "Request body must contain valid JSON.");
}

export function notFoundResponse(): Response {
  return errorResponse(404, "not_found", "The requested lead was not found.");
}

export function duplicateLeadResponse(existingLeadId?: string): Response {
  return errorResponse(
    409,
    "duplicate_lead",
    "A lead with this phone number already exists.",
    undefined,
    existingLeadId ? { existing_lead_id: existingLeadId } : undefined,
  );
}

export function invalidStatusTransitionResponse(from: string, allowed: readonly string[]): Response {
  const next = allowed.length > 0 ? allowed.join(", ") : "none (this status is final)";
  return errorResponse(
    409,
    "invalid_status_transition",
    `Cannot change status from ${from}. Allowed next statuses: ${next}.`,
  );
}

export function conflictResponse(): Response {
  return errorResponse(409, "conflict", "This lead changed while you were updating it. Please retry.");
}

export function internalErrorResponse(error: unknown): Response {
  logInternalError(error);
  return errorResponse(500, "internal_error", "An unexpected error occurred.");
}

function logInternalError(error: unknown): void {
  if (error instanceof Error) {
    console.error("API request failed:", {
      message: redactSecrets(error.message),
      stack: redactSecrets(error.stack),
    });
    return;
  }

  const fields = error && typeof error === "object"
    ? (error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown })
    : { message: error };

  console.error("API request failed:", {
    message: redactSecrets(fields.message),
    code: redactSecrets(fields.code),
    details: redactSecrets(fields.details),
    hint: redactSecrets(fields.hint),
  });
}

function redactSecrets(value: unknown): unknown {
  if (typeof value !== "string") return value;

  return [process.env.API_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY]
    .filter((secret): secret is string => Boolean(secret))
    .reduce((text, secret) => text.split(secret).join("[redacted]"), value);
}
