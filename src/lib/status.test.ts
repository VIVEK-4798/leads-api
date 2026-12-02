import { describe, expect, it } from "vitest";
import { ALLOWED_TRANSITIONS, canTransition, type LeadStatus } from "./status";

const statuses: LeadStatus[] = [
  "new",
  "contacted",
  "qualified",
  "closed_won",
  "closed_lost",
];

describe("lead status transitions", () => {
  it.each(statuses.flatMap((from) =>
    statuses.map((to) => [from, to] as const),
  ))("checks %s -> %s", (from, to) => {
    const allowed = from === to || ALLOWED_TRANSITIONS[from].includes(to);
    expect(canTransition(from, to)).toBe(allowed);
  });

  it("keeps closed statuses final while allowing an unchanged status", () => {
    expect(ALLOWED_TRANSITIONS.closed_won).toEqual([]);
    expect(ALLOWED_TRANSITIONS.closed_lost).toEqual([]);
    expect(canTransition("closed_won", "closed_won")).toBe(true);
    expect(canTransition("closed_lost", "closed_lost")).toBe(true);
  });
});
