import type { SupabaseClient } from "@supabase/supabase-js";
import { resend, FROM_EMAIL, BOOKINGS_NOTIFY_EMAIL } from "./resend";
import { escapeHtml } from "./bookingReceiptEmailHtml";

export type UnrecordedPayment = {
  reference: string;
  amountPesewas: number;
  customerEmail: string;
  reason: string;
  metadata?: Record<string, unknown> | null;
};

const EVENT_TYPE = "payment_not_recorded";

/**
 * A customer paid on Paystack but no booking could be created. Never let that
 * pass silently: keep a durable record in booking_security_events and email
 * the bookings inbox so staff can create the booking by hand.
 *
 * Paystack retries failed webhooks, so the email is sent only the first time a
 * reference is reported.
 */
export async function reportUnrecordedPayment(
  supabaseAdmin: SupabaseClient,
  payment: UnrecordedPayment,
): Promise<void> {
  console.error(`[payment-alert] ${payment.reference}: ${payment.reason}`, payment);

  let alreadyReported = false;
  try {
    const { data } = await supabaseAdmin
      .from("booking_security_events")
      .select("id")
      .eq("event_type", EVENT_TYPE)
      .contains("metadata", { reference: payment.reference })
      .limit(1);
    alreadyReported = Boolean(data && data.length > 0);
  } catch {
    // Lookup is best-effort; worst case staff get a duplicate email.
  }

  if (!alreadyReported) {
    const { error } = await supabaseAdmin.from("booking_security_events").insert({
      event_type: EVENT_TYPE,
      detail: payment.reason,
      metadata: {
        reference: payment.reference,
        amount: payment.amountPesewas / 100,
        customerEmail: payment.customerEmail,
        bookingDetails: payment.metadata ?? null,
      },
    });
    if (error) console.error("[payment-alert] Failed to store record:", error.message);
  }

  if (alreadyReported) return;

  const meta = payment.metadata ?? {};
  const rows: [string, unknown][] = [
    ["Paystack reference", payment.reference],
    ["Amount paid (GHS)", (payment.amountPesewas / 100).toFixed(2)],
    ["Customer email", payment.customerEmail],
    ["Customer name", meta.customerName],
    ["Phone", meta.customerPhone],
    ["Tour", meta.packageName ?? meta.tourSlug],
    ["Date", meta.date],
    ["Time", meta.timeSlot],
    ["Guests", meta.numberOfPeople],
    ["Why it wasn't saved", payment.reason],
  ];

  try {
    const { error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: [BOOKINGS_NOTIFY_EMAIL],
      replyTo: payment.customerEmail || undefined,
      subject: `ACTION NEEDED: payment received but booking not saved (${payment.reference})`,
      html: `
        <p><strong>A customer paid on Paystack, but the website could not save their booking.</strong></p>
        <p>Please check the payment in the Paystack dashboard and add the booking manually.</p>
        <table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">
          ${rows
            .filter(([, value]) => value !== undefined && value !== null && value !== "")
            .map(
              ([label, value]) =>
                `<tr><td style="color:#6b7280">${escapeHtml(label)}</td><td><strong>${escapeHtml(String(value))}</strong></td></tr>`,
            )
            .join("")}
        </table>`,
    });
    if (error) console.error("[payment-alert] Email failed:", error);
  } catch (err) {
    console.error("[payment-alert] Email error:", err);
  }
}
