import { checkApiKey } from "@/lib/auth";
import {
  conflictResponse,
  internalErrorResponse,
  invalidJsonResponse,
  invalidStatusTransitionResponse,
  notFoundResponse,
  validationErrorResponse,
  validationFieldErrorResponse,
} from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { canTransition, ALLOWED_TRANSITIONS, type LeadStatus } from "@/lib/status";
import { leadIdSchema, updateLeadSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const auth = checkApiKey(request);
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  if (!leadIdSchema.safeParse(id).success) {
    return validationFieldErrorResponse("id", "ID must be a valid UUID.");
  }

  try {
    const { data, error } = await supabase
      .from("leads")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) return internalErrorResponse(error);
    if (!data) return notFoundResponse();

    return Response.json({ data });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = checkApiKey(request);
  if (!auth.authorized) return auth.response;

  const { id } = await params;
  if (!leadIdSchema.safeParse(id).success) {
    return validationFieldErrorResponse("id", "ID must be a valid UUID.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidJsonResponse();
  }

  const parsed = updateLeadSchema.safeParse(body);
  if (!parsed.success) return validationErrorResponse(parsed.error);

  try {
    const { data: current, error: loadError } = await supabase
      .from("leads")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (loadError) return internalErrorResponse(loadError);
    if (!current) return notFoundResponse();

    const { status, note } = parsed.data;
    if (status && !canTransition(current.status as LeadStatus, status)) {
      return invalidStatusTransitionResponse(
        current.status,
        ALLOWED_TRANSITIONS[current.status as LeadStatus],
      );
    }

    if (!note && status === current.status) {
      return Response.json({ data: current });
    }

    const updates: { status?: LeadStatus; notes?: string | null } = {};
    if (status) updates.status = status;
    if (note) {
      const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
      const entry = `[${timestamp}] ${note.replace(/[\r\n]+/g, " ")}`;
      updates.notes = current.notes ? `${current.notes}\n${entry}` : entry;
    }

    const { data: updated, error: updateError } = await supabase
      .from("leads")
      .update(updates)
      .eq("id", id)
      .eq("updated_at", current.updated_at)
      .select("*")
      .maybeSingle();

    if (updateError) return internalErrorResponse(updateError);
    if (!updated) return conflictResponse();

    return Response.json({ data: updated });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
