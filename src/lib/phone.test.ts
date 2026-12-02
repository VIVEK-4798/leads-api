import { describe, expect, it } from "vitest";
import { normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it.each([
    "(416) 555-1234",
    "416-555-1234",
    "416.555.1234",
    "416 555 1234",
    "4165551234",
    "1-416-555-1234",
    "+1 416 555 1234",
    "001 416 555 1234",
  ])("normalizes %s", (input) => {
    expect(normalizePhone(input)).toBe("+14165551234");
  });

  it.each([
    "416555123", // Too short.
    "41655512345", // Too long without a country code.
    "1165551234", // Area code starts with 1.
    "4161551234", // Exchange starts with 1.
    "0165551234", // Area code starts with 0.
    "4160551234", // Exchange starts with 0.
    "4165551234 ext 2",
    "+44 20 1234 5678",
  ])("rejects %s", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});
