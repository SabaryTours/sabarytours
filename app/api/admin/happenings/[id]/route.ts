import { NextResponse } from "next/server";
import { createClient as createServerClient } from "../../../../utils/supabase/server";
import { createClient } from "@supabase/supabase-js";
import { withSiteRevalidation } from "../../../../lib/revalidateSite";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/** True when the database hasn't had the ends_on migration yet. */
function isMissingEndsOnColumn(error: { message?: string } | null): boolean {
  const message = error?.message || "";
  return /ends_on/i.test(message) && /(schema cache|does not exist|column)/i.test(message);
}

async function handlePATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!['admin', 'owner'].includes(profile?.role || '')) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const resolvedParams = params instanceof Promise ? await params : params;
    const { id } = resolvedParams;
    const updates = (await request.json()) as Record<string, unknown>;

    let { data, error } = await supabaseAdmin
      .from("now_happenings")
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    if (isMissingEndsOnColumn(error)) {
      // Not migrated yet: save without the date rather than failing.
      delete updates.ends_on;
      ({ data, error } = await supabaseAdmin.from("now_happenings").update(updates).eq("id", id).select().single());
    }

    if (error) throw error;

    return NextResponse.json({ happening: data }, { status: 200 });
  } catch (err: any) {
    console.error("Admin happenings PATCH error:", err);
    return NextResponse.json(
      { error: err?.message ?? "Failed to update happening" },
      { status: 500 }
    );
  }
}

async function handleDELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!['admin', 'owner'].includes(profile?.role || '')) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const resolvedParams = params instanceof Promise ? await params : params;
    const { id } = resolvedParams;

    const { error } = await supabaseAdmin
      .from("now_happenings")
      .delete()
      .eq("id", id);

    if (error) throw error;

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err: any) {
    console.error("Admin happenings DELETE error:", err);
    return NextResponse.json(
      { error: err?.message ?? "Failed to delete happening" },
      { status: 500 }
    );
  }
}

export const PATCH = withSiteRevalidation(handlePATCH);
export const DELETE = withSiteRevalidation(handleDELETE);
