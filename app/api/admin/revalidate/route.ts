import { NextResponse } from "next/server";
import { requireAdminUser } from "../../../lib/adminAuth";
import { revalidatePublicSite } from "../../../lib/revalidateSite";

/** For admin screens that write to Supabase directly from the browser. */
export async function POST() {
  const auth = await requireAdminUser();
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: auth.status });
  }
  revalidatePublicSite();
  return NextResponse.json({ success: true });
}
