import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFrom, resultQueue, queryLog } = vi.hoisted(() => {
  const resultQueue: Array<{ data: any; error: any }> = [];
  const queryLog: Array<{ table: string; operations: unknown[][] }> = [];
  const mockFrom = vi.fn((table: string) => {
    const operations: unknown[][] = [];
    queryLog.push({ table, operations });
    const query: Record<string, any> = {};
    const chainMethods = ["select", "insert", "update", "eq", "or", "order", "limit"];

    for (const method of chainMethods) {
      query[method] = (...args: unknown[]) => {
        operations.push([method, ...args]);
        return query;
      };
    }

    const takeResult = () => resultQueue.shift() ?? { data: null, error: null };
    query.single = () => Promise.resolve(takeResult());
    query.maybeSingle = () => Promise.resolve(takeResult());
    query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(takeResult()).then(resolve, reject);
    return query;
  });

  return { mockFrom, resultQueue, queryLog };
});

vi.mock("@/lib/supabase", () => ({ supabase: { from: mockFrom } }));

import { GET as listLeads, POST } from "./route";
import { GET as getLead, PATCH } from "./[id]/route";

const id = "123e4567-e89b-42d3-a456-426614174000";
const otherId = "123e4567-e89b-42d3-a456-426614174001";
const createdAt = "2026-12-01T10:30:00.000Z";
const updatedAt = "2026-12-01T10:30:00.000Z";
const validLead = {
  name: "Jamie Doe",
  phone: "(416) 555-1234",
  source: "website",
};

function request(
  url: string,
  method: string,
  body?: string,
  key: string | null = "test-api-key",
): Request {
  const headers = new Headers();
  if (key !== null) headers.set("x-api-key", key);
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(url, { method, headers, ...(body === undefined ? {} : { body }) });
}

function jsonRequest(url: string, method: string, body: unknown, key: string | null = "test-api-key") {
  return request(url, method, JSON.stringify(body), key);
}

function context(leadId: string) {
  return { params: Promise.resolve({ id: leadId }) };
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: "Jamie Doe",
    phone: "+14165551234",
    email: null,
    source: "website",
    status: "new",
    budget: null,
    looking_for: null,
    notes: null,
    created_at: createdAt,
    updated_at: updatedAt,
    ...overrides,
  };
}

async function responseBody(response: Response) {
  return response.json();
}

beforeEach(() => {
  process.env.API_KEY = "test-api-key";
  resultQueue.length = 0;
  queryLog.length = 0;
  mockFrom.mockClear();
  vi.restoreAllMocks();
});

describe("API key protection", () => {
  it.each([
    ["POST /api/leads", () => POST(request("http://localhost/api/leads", "POST", "{}", null))],
    ["GET /api/leads", () => listLeads(request("http://localhost/api/leads", "GET", undefined, null))],
    ["GET /api/leads/:id", () => getLead(request(`http://localhost/api/leads/${id}`, "GET", undefined, null), context(id))],
    ["PATCH /api/leads/:id", () => PATCH(jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { status: "contacted" }, null), context(id))],
  ])("rejects missing keys on %s", async (_label, call) => {
    const response = await call();
    expect(response.status).toBe(401);
    expect(await responseBody(response)).toEqual({
      error: { code: "unauthorized", message: "Missing or invalid API key." },
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it.each([
    ["POST /api/leads", () => POST(request("http://localhost/api/leads", "POST", "{}", "wrong"))],
    ["GET /api/leads", () => listLeads(request("http://localhost/api/leads", "GET", undefined, "wrong"))],
    ["GET /api/leads/:id", () => getLead(request(`http://localhost/api/leads/${id}`, "GET", undefined, "wrong"), context(id))],
    ["PATCH /api/leads/:id", () => PATCH(jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { status: "contacted" }, "wrong"), context(id))],
  ])("rejects wrong keys on %s", async (_label, call) => {
    expect((await call()).status).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("POST /api/leads", () => {
  it("creates a lead with normalized phone and status new", async () => {
    resultQueue.push({ data: row(), error: null });
    const response = await POST(jsonRequest("http://localhost/api/leads", "POST", validLead));

    expect(response.status).toBe(201);
    expect(await responseBody(response)).toEqual({ data: row() });
    const insert = queryLog[0].operations.find(([method]) => method === "insert");
    expect(insert?.[1]).toMatchObject({ phone: "+14165551234", status: "new" });
  });

  it.each(["416-555-1234", "+1 416 555 1234", "001 416 555 1234"]) (
    "normalizes messy phone %s",
    async (phone) => {
      resultQueue.push({ data: row(), error: null });
      const response = await POST(jsonRequest("http://localhost/api/leads", "POST", { ...validLead, phone }));
      expect(response.status).toBe(201);
      expect(queryLog[0].operations.find(([method]) => method === "insert")?.[1]).toMatchObject({
        phone: "+14165551234",
      });
    },
  );

  it.each([
    [{ phone: validLead.phone, source: validLead.source }],
    [{ name: validLead.name, source: validLead.source }],
    [{ name: validLead.name, phone: validLead.phone }],
    [{ ...validLead, phone: "416555123" }],
    [{ ...validLead, email: "bad-email" }],
    [{ ...validLead, source: "unknown" }],
    [{ ...validLead, budget: -10 }],
    [{ ...validLead, status: "closed_won" }],
    [{ ...validLead, id }],
    [{ ...validLead, created_at: createdAt }],
    [{ ...validLead, updated_at: updatedAt }],
    [{ ...validLead, extra: true }],
  ])("rejects invalid create body %j", async (body) => {
    const response = await POST(jsonRequest("http://localhost/api/leads", "POST", body));
    expect(response.status).toBe(400);
    expect((await responseBody(response)).error.code).toBe("validation_error");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns invalid_json for malformed JSON", async () => {
    const response = await POST(request("http://localhost/api/leads", "POST", "{"));
    expect(response.status).toBe(400);
    expect((await responseBody(response)).error.code).toBe("invalid_json");
  });

  it("returns duplicate_lead with the existing id after a unique violation", async () => {
    resultQueue.push(
      { data: null, error: { code: "23505", message: "duplicate key violates leads_phone_unique" } },
      { data: { id: otherId }, error: null },
    );
    const response = await POST(jsonRequest("http://localhost/api/leads", "POST", validLead));
    expect(response.status).toBe(409);
    expect((await responseBody(response)).error).toMatchObject({
      code: "duplicate_lead",
      existing_lead_id: otherId,
    });
    expect(mockFrom).toHaveBeenCalledTimes(2);
  });
});

describe("GET /api/leads", () => {
  it("uses the default limit and returns a null cursor on the last page", async () => {
    resultQueue.push({ data: [row()], error: null });
    const response = await listLeads(request("http://localhost/api/leads", "GET"));
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.pagination).toEqual({ limit: 20, has_more: false, next_cursor: null });
    expect(queryLog[0].operations).toContainEqual(["limit", 21]);
  });

  it("filters by status and source", async () => {
    resultQueue.push({ data: [], error: null });
    await listLeads(request("http://localhost/api/leads?status=contacted&source=website", "GET"));
    expect(queryLog[0].operations).toContainEqual(["eq", "status", "contacted"]);
    expect(queryLog[0].operations).toContainEqual(["eq", "source", "website"]);
  });

  it.each(["limit=101", "status=bad"]) ("rejects invalid query %s", async (query) => {
    const response = await listLeads(request(`http://localhost/api/leads?${query}`, "GET"));
    expect(response.status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns a cursor when another page is available", async () => {
    resultQueue.push({ data: [row(), row({ id: otherId, created_at: "2026-11-30T10:30:00.000Z" })], error: null });
    const response = await listLeads(request("http://localhost/api/leads?limit=1", "GET"));
    const body = await responseBody(response);

    expect(body.pagination.has_more).toBe(true);
    expect(body.pagination.next_cursor).toBe(
      Buffer.from(JSON.stringify({ created_at: createdAt, id }), "utf8").toString("base64url"),
    );
  });

  it("uses a valid cursor in the keyset filter", async () => {
    resultQueue.push({ data: [], error: null });
    const cursor = Buffer.from(JSON.stringify({ created_at: createdAt, id }), "utf8").toString("base64url");
    await listLeads(request(`http://localhost/api/leads?cursor=${cursor}`, "GET"));

    expect(queryLog[0].operations).toContainEqual([
      "or",
      `created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`,
    ]);
  });

  it.each([
    "not-a-cursor",
    Buffer.from(JSON.stringify({ created_at: "yesterday", id }), "utf8").toString("base64url"),
    Buffer.from(JSON.stringify({ created_at: createdAt, id: "not-a-uuid" }), "utf8").toString("base64url"),
  ])("rejects invalid cursor %s", async (cursor) => {
    const response = await listLeads(request(`http://localhost/api/leads?cursor=${encodeURIComponent(cursor)}`, "GET"));
    expect(response.status).toBe(400);
    expect((await responseBody(response)).error.details[0].field).toBe("cursor");
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("GET /api/leads/:id", () => {
  it("returns a found lead", async () => {
    resultQueue.push({ data: row(), error: null });
    const response = await getLead(request(`http://localhost/api/leads/${id}`, "GET"), context(id));
    expect(response.status).toBe(200);
    expect(await responseBody(response)).toEqual({ data: row() });
  });

  it("returns not_found for an unknown id", async () => {
    resultQueue.push({ data: null, error: null });
    const response = await getLead(request(`http://localhost/api/leads/${id}`, "GET"), context(id));
    expect(response.status).toBe(404);
    expect((await responseBody(response)).error.code).toBe("not_found");
  });

  it("rejects malformed ids", async () => {
    const response = await getLead(request("http://localhost/api/leads/bad-id", "GET"), context("bad-id"));
    expect(response.status).toBe(400);
    expect((await responseBody(response)).error.code).toBe("validation_error");
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/leads/:id", () => {
  it("updates an allowed status", async () => {
    resultQueue.push(
      { data: row(), error: null },
      { data: row({ status: "contacted" }), error: null },
    );
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { status: "contacted" }),
      context(id),
    );
    expect(response.status).toBe(200);
    expect((await responseBody(response)).data.status).toBe("contacted");
  });

  it("returns the current lead without writing when status is unchanged", async () => {
    const current = row({ status: "contacted" });
    resultQueue.push({ data: current, error: null });
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { status: "contacted" }),
      context(id),
    );

    expect(response.status).toBe(200);
    expect(await responseBody(response)).toEqual({ data: current });
    expect(queryLog).toHaveLength(1);
  });

  it.each([
    ["qualified", "contacted"],
    ["closed_won", "closed_lost"],
  ])("rejects transition from %s to %s", async (from, to) => {
    resultQueue.push({ data: row({ status: from }), error: null });
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { status: to }),
      context(id),
    );
    expect(response.status).toBe(409);
    expect((await responseBody(response)).error.code).toBe("invalid_status_transition");
    expect(resultQueue).toHaveLength(0);
  });

  it("appends a timestamped note and preserves old notes", async () => {
    resultQueue.push(
      { data: row({ notes: "Previous note" }), error: null },
      { data: row({ notes: "Previous note\n[2026-12-01T10:30:00Z] Call tomorrow" }), error: null },
    );
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { note: "  Call tomorrow  " }),
      context(id),
    );
    expect(response.status).toBe(200);
    const update = queryLog[1].operations.find(([method]) => method === "update");
    expect((update?.[1] as { notes: string }).notes).toMatch(/^Previous note\n\[\d{4}-\d\d-\d\dT.*Z\] Call tomorrow$/);
    expect(queryLog[1].operations).toContainEqual(["eq", "updated_at", updatedAt]);
  });

  it.each([
    {},
    { name: "Not allowed" },
    { phone: "+14165551234" },
  ])("rejects empty or unsupported patch bodies %j", async (body) => {
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", body),
      context(id),
    );
    expect(response.status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns not_found for an unknown lead", async () => {
    resultQueue.push({ data: null, error: null });
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { note: "Hello" }),
      context(id),
    );
    expect(response.status).toBe(404);
  });

  it("returns conflict if optimistic locking updates no row", async () => {
    resultQueue.push({ data: row(), error: null }, { data: null, error: null });
    const response = await PATCH(
      jsonRequest(`http://localhost/api/leads/${id}`, "PATCH", { note: "Retry me" }),
      context(id),
    );
    expect(response.status).toBe(409);
    expect((await responseBody(response)).error.code).toBe("conflict");
  });
});

describe("internal errors", () => {
  it("logs Error instances with their message and stack", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("connection failed");
    resultQueue.push({ data: null, error });
    const response = await getLead(request(`http://localhost/api/leads/${id}`, "GET"), context(id));

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith("API request failed:", {
      message: "connection failed",
      stack: error.stack,
    });
  });

  it("returns a generic 500 response and does not leak database messages", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    resultQueue.push({ data: null, error: { message: "database rejected test-api-key" } });
    const response = await getLead(request(`http://localhost/api/leads/${id}`, "GET"), context(id));
    const body = await responseBody(response);

    expect(response.status).toBe(500);
    expect(body.error.code).toBe("internal_error");
    expect(JSON.stringify(body)).not.toContain("database rejected");
    expect(log).toHaveBeenCalledWith("API request failed:", {
      message: "database rejected [redacted]",
      code: undefined,
      details: undefined,
      hint: undefined,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-api-key");
  });
});
