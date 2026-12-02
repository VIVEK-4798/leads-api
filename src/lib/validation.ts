import { z } from "zod";
import { normalizePhone } from "./phone";

export const leadSources = [
  "website",
  "instagram",
  "facebook",
  "phone",
  "referral",
] as const;

export const leadStatuses = [
  "new",
  "contacted",
  "qualified",
  "closed_won",
  "closed_lost",
] as const;

export const leadIdSchema = z.string().uuid();

const optionalText = (max: number) =>
  z.string().trim().max(max);

function hasAtMostTwoDecimalPlaces(value: number): boolean {
  const [coefficient, exponentText] = value.toString().toLowerCase().split("e");
  const decimalPlaces = coefficient.split(".")[1]?.length ?? 0;
  const exponent = exponentText ? Number(exponentText) : 0;

  return Math.max(0, decimalPlaces - exponent) <= 2;
}

export const createLeadSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    phone: z
      .string()
      .transform((value, context) => {
        const normalized = normalizePhone(value);
        if (!normalized) {
          context.addIssue({ code: "custom", message: "Enter a valid Canadian or North American phone number." });
          return z.NEVER;
        }
        return normalized;
      }),
    email: z.preprocess(
      (value) =>
        typeof value === "string" ? value.trim().toLowerCase() || undefined : value,
      z.string().email().optional(),
    ),
    source: z.enum(leadSources),
    budget: z
      .number()
      .finite()
      .min(0)
      .refine(hasAtMostTwoDecimalPlaces, {
        message: "Enter an amount with no more than 2 decimal places.",
      })
      .optional(),
    looking_for: optionalText(1000).optional(),
    notes: optionalText(5000).optional(),
  })
  .strict();

export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const updateLeadSchema = z
  .object({
    status: z.enum(leadStatuses).optional(),
    note: z.string().trim().min(1).max(5000).optional(),
  })
  .strict()
  .refine((value) => value.status !== undefined || value.note !== undefined, {
    message: "Provide a status or note to update.",
  });

export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

const queryLimit = z.preprocess(
  (value) => (typeof value === "string" ? Number(value) : value),
  z.number().int().min(1).max(100).default(20),
);

export const listQuerySchema = z
  .object({
    status: z.enum(leadStatuses).optional(),
    source: z.enum(leadSources).optional(),
    limit: queryLimit,
    cursor: z.string().optional(),
  })
  .strict();

export type ListQuery = z.infer<typeof listQuerySchema>;
