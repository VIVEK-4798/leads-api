import { createHash, timingSafeEqual } from "node:crypto";

// A single shared API key is sent in a header, compared in constant time, and fails closed.
export function checkApiKey(request: Request):
  | { authorized: true }
  | { authorized: false; response: Response } {
  const expectedKey = process.env.API_KEY;
  const receivedKey = request.headers.get("x-api-key");

  if (!expectedKey || !receivedKey) {
    return unauthorized();
  }

  // Hash both strings so the comparison always uses equal-length values.
  const expectedHash = createHash("sha256").update(expectedKey).digest();
  const receivedHash = createHash("sha256").update(receivedKey).digest();

  if (!timingSafeEqual(expectedHash, receivedHash)) {
    return unauthorized();
  }

  return { authorized: true };
}

function unauthorized(): { authorized: false; response: Response } {
  return {
    authorized: false,
    response: Response.json(
      {
        error: {
          code: "unauthorized",
          message: "Missing or invalid API key.",
        },
      },
      { status: 401 },
    ),
  };
}
