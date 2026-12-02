import { z } from "zod";

const cursorSchema = z
  .object({
    created_at: z.string().datetime({ offset: true }),
    id: z.string().uuid(),
  })
  .strict();

export type LeadCursor = z.infer<typeof cursorSchema>;

export function decodeCursor(value: string): LeadCursor | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;

  try {
    const json = Buffer.from(value, "base64url").toString("utf8");
    if (Buffer.from(json, "utf8").toString("base64url") !== value) return null;

    const parsed: unknown = JSON.parse(json);
    const result = cursorSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function encodeCursor(cursor: LeadCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}
