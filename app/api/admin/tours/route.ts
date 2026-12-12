import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient as createServerClient } from "../../../utils/supabase/server";
import {
  isMissingTourCapacityColumnError,
  isMissingTourTypeColumnError,
  stripTourCapacityFields,
  stripTourTypeField,
  TOUR_CAPACITY_MIGRATION_HINT,
  TOUR_TYPE_MIGRATION_HINT,
} from "../../../lib/tourSchema";
import { withSiteRevalidation } from "../../../lib/revalidateSite";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
// Initialize Supabase client with the Service Role key to bypass RLS securely on the server
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

async function handlePOST(request: Request) {
  try {
    // Admin auth guard
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!['admin', 'owner'].includes(profile?.role || '')) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { tourInput, imagesInput, tourId, priceInput } = body;

    const MAX_FEATURED = 4;
    if (tourInput?.is_featured) {
      let countQuery = supabaseAdmin
        .from("tours")
        .select("id", { count: "exact", head: true })
        .eq("is_featured", true)
        .eq("status", "published");

      if (tourId) {
        countQuery = countQuery.neq("id", tourId);
      }

      const { count, error: countError } = await countQuery;
      if (countError) throw countError;
      if ((count ?? 0) >= MAX_FEATURED) {
        return NextResponse.json(
          {
            success: false,
            error: `You can feature at most ${MAX_FEATURED} tours. Unfeature another tour first.`,
          },
          { status: 400 },
        );
      }
    }

    let finalTourId = tourId;
    let capacityMigrationWarning: string | undefined;

    /** Drops a column the database hasn't been migrated for yet, so the save still lands. */
    const stripUnmigrated = (
      message: string,
      input: Record<string, unknown>,
    ): { input: Record<string, unknown>; warning: string } | null => {
      if (isMissingTourCapacityColumnError(message)) {
        return { input: stripTourCapacityFields(input), warning: TOUR_CAPACITY_MIGRATION_HINT };
      }
      if (isMissingTourTypeColumnError(message)) {
        return { input: stripTourTypeField(input), warning: TOUR_TYPE_MIGRATION_HINT };
      }
      return null;
    };

    // 1. Upsert Tour
    if (finalTourId) {
      const { error: tourError } = await supabaseAdmin.from("tours").update(tourInput).eq("id", finalTourId);
      const updateFallback = tourError ? stripUnmigrated(tourError.message, tourInput) : null;
      if (updateFallback) {
        const { error: retryError } = await supabaseAdmin
          .from("tours")
          .update(updateFallback.input)
          .eq("id", finalTourId);
        if (retryError) throw retryError;
        capacityMigrationWarning = updateFallback.warning;
      } else if (tourError) {
        throw tourError;
      }
    } else {
      const { data: newTour, error: tourError } = await supabaseAdmin.from("tours").insert(tourInput).select().single();
      const insertFallback = tourError ? stripUnmigrated(tourError.message, tourInput) : null;
      if (insertFallback) {
        const { data: retriedTour, error: retryError } = await supabaseAdmin
          .from("tours")
          .insert(insertFallback.input)
          .select()
          .single();
        if (retryError) throw retryError;
        finalTourId = retriedTour.id;
        capacityMigrationWarning = insertFallback.warning;
      } else if (tourError) {
        throw tourError;
      } else {
        finalTourId = newTour.id;
      }
    }

    // 2. Upsert Tour Prices (supports multiple tiers)
    if (priceInput) {
      await supabaseAdmin.from("tour_prices").delete().eq("tour_id", finalTourId);

      const tiers = Array.isArray(priceInput)
        ? priceInput
        : priceInput.amount !== undefined
        ? [{ amount: priceInput.amount, currency: priceInput.currency || "GHS", name: "Base Price" }]
        : [];

      const normalizedTiers = tiers
        .map((tier: any) => ({
          tour_id: finalTourId,
          amount: Number(tier.amount),
          currency: tier.currency || "GHS",
          name: (tier.name || "Base Price").toString().trim(),
          package: (tier.package || "").toString().trim() || null,
        }))
        .filter((tier: any) => Number.isFinite(tier.amount) && tier.amount >= 0);

      if (normalizedTiers.length > 0) {
        const { error: priceError } = await supabaseAdmin.from("tour_prices").insert(normalizedTiers);
        if (priceError && /package/i.test(priceError.message) && /(schema cache|does not exist|column)/i.test(priceError.message)) {
          // Database not migrated for package types yet: save the prices without them.
          const withoutPackages = normalizedTiers.map((tier: Record<string, unknown>) => {
            const rest = { ...tier };
            delete rest.package;
            return rest;
          });
          const { error: retryError } = await supabaseAdmin.from("tour_prices").insert(withoutPackages);
          if (retryError) throw retryError;
          if (normalizedTiers.some((tier: { package?: string | null }) => tier.package)) {
            capacityMigrationWarning =
              "Prices saved, but package names were dropped. Run the tour_price_packages migration in Supabase to enable package types.";
          }
        } else if (priceError) {
          throw priceError;
        }
      }
    }


    // 4. Upsert Images
    if (imagesInput && Array.isArray(imagesInput)) {
      await supabaseAdmin.from("tour_images").delete().eq("tour_id", finalTourId);
      if (imagesInput.length > 0) {
        const imageInserts = imagesInput.map((url: string, index: number) => ({
          tour_id: finalTourId,
          image_url: url.trim(),
          display_order: index,
        }));
        await supabaseAdmin.from("tour_images").insert(imageInserts);
      }
    }

    return NextResponse.json({
      success: true,
      tourId: finalTourId,
      ...(capacityMigrationWarning ? { warning: capacityMigrationWarning } : {}),
    });
  } catch (error: any) {
    console.error("Error creating/updating tour via Admin API:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

async function handleDELETE(request: Request) {
  try {
    // Admin auth guard
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!['admin', 'owner'].includes(profile?.role || '')) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const url = new URL(request.url);
    const id = url.searchParams.get("id");

    if (!id) {
      return NextResponse.json({ success: false, error: "Missing tour ID" }, { status: 400 });
    }

    // Cascade delete: images, prices, then tour
    await supabaseAdmin.from("tour_images").delete().eq("tour_id", id);
    await supabaseAdmin.from("tour_prices").delete().eq("tour_id", id);

    const { error } = await supabaseAdmin.from("tours").delete().eq("id", id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting tour via Admin API:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export const POST = withSiteRevalidation(handlePOST);
export const DELETE = withSiteRevalidation(handleDELETE);
