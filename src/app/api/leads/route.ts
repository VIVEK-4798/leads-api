import { checkApiKey } from "@/lib/auth";
import { decodeCursor, encodeCursor } from "@/lib/cursor";
import {
  duplicateLeadResponse,
  internalErrorResponse,
  invalidJsonResponse,
  validationFieldErrorResponse,
  validationErrorResponse,
} from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { createLeadSchema, listQuerySchema } from "@/lib/validation";

export async function POST(request: Request) {
  const auth = checkApiKey(request);
  if (!auth.authorized) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidJsonResponse();
  }

  const parsed = createLeadSchema.safeParse(body);
  if (!parsed.success) return validationErrorResponse(parsed.error);

  try {
    const { data, error } = await supabase
      .from("leads")
      .insert({ ...parsed.data, status: "new" })
      .select("*")
      .single();

    if (error) {
      if (isPhoneDuplicate(error)) {
        const { data: existing } = await supabase
          .from("leads")
          .select("id")
          .eq("phone", parsed.data.phone)
          .maybeSingle();

        return duplicateLeadResponse(existing?.id);
      }
      return internalErrorResponse(error);
    }

    return Response.json({ data }, { status: 201 });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function GET(request: Request) {
  const auth = checkApiKey(request);
  if (!auth.authorized) return auth.response;

  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  const parsed = listQuerySchema.safeParse(params);
  if (!parsed.success) return validationErrorResponse(parsed.error);

  const { limit, cursor: cursorValue, status, source } = parsed.data;
  const cursor = cursorValue ? decodeCursor(cursorValue) : null;
  if (cursorValue && !cursor) {
    return validationFieldErrorResponse("cursor", "Cursor must be a valid page cursor.");
  }

  try {
    let query = supabase.from("leads").select("*");
    if (status) query = query.eq("status", status);
    if (source) query = query.eq("source", source);
    if (cursor) {
      // Both values are validated before interpolating them into PostgREST's filter expression.
      query = query.or(
        `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`,
      );
    }

    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);

    if (error) return internalErrorResponse(error);

    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const leads = hasMore ? rows.slice(0, limit) : rows;
    const lastLead = leads.at(-1);
    const nextCursor = hasMore && lastLead
      ? encodeCursor({ created_at: lastLead.created_at, id: lastLead.id })
      : null;

    return Response.json({
      data: leads,
      pagination: { limit, has_more: hasMore, next_cursor: nextCursor },
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

function isPhoneDuplicate(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const dbError = error as { code?: string; message?: string; details?: string; hint?: string };
  const text = [dbError.message, dbError.details, dbError.hint].filter(Boolean).join(" ");
  return dbError.code === "23505" && text.includes("leads_phone_unique");
}
