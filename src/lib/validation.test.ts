import { describe, expect, it } from "vitest";
import {
  createLeadSchema,
  listQuerySchema,
  updateLeadSchema,
} from "./validation";

const validLead = {
  name: "  Jamie Doe  ",
  phone: "(416) 555-1234",
  source: "website",
};

describe("createLeadSchema", () => {
  it("trims and normalizes valid input", () => {
    expect(
      createLeadSchema.parse({ ...validLead, email: "  JAMIE@example.com " }),
    ).toMatchObject({
      name: "Jamie Doe",
      phone: "+14165551234",
      email: "jamie@example.com",
    });
  });

  it.each([
    [{ phone: "4165551234", source: "website" }, "name"],
    [{ ...validLead, email: "not-an-email" }, "email"],
    [{ ...validLead, budget: -1 }, "budget"],
    [{ ...validLead, source: "unknown" }, "source"],
    [{ ...validLead, status: "closed_won" }, "status"],
    [{ ...validLead, id: "caller-id" }, "id"],
  ])("rejects invalid create input %j", (input, _field) => {
    expect(createLeadSchema.safeParse(input).success).toBe(false);
  });

  it("treats an empty email as not provided", () => {
    expect(createLeadSchema.parse({ ...validLead, email: "  " }).email).toBeUndefined();
  });

  it("rejects string budgets", () => {
    expect(createLeadSchema.safeParse({ ...validLead, budget: "abc" }).success).toBe(false);
  });

  it("rejects budgets with more than two decimal places", () => {
    expect(createLeadSchema.safeParse({ ...validLead, budget: 1.234 }).success).toBe(false);
  });

  it("accepts common decimal amounts without floating point rounding errors", () => {
    expect(createLeadSchema.safeParse({ ...validLead, budget: 0.29 }).success).toBe(true);
  });
});

describe("updateLeadSchema", () => {
  it("rejects an empty PATCH body", () => {
    expect(updateLeadSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a trimmed status or note update", () => {
    expect(updateLeadSchema.parse({ note: "  Call tomorrow  " })).toEqual({ note: "Call tomorrow" });
  });
});

describe("listQuerySchema", () => {
  it("defaults limit to 20 and parses a numeric query string", () => {
    expect(listQuerySchema.parse({}).limit).toBe(20);
    expect(listQuerySchema.parse({ limit: "50" }).limit).toBe(50);
  });
});
