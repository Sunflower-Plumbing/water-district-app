import { NextResponse } from "next/server";
import { isSupabaseAdminConfigured, isTwilioConfigured } from "@/lib/config";
import { audit, createAdminClient } from "@/lib/supabase/server";
import { toE164US } from "@/lib/phone";
import { confirmationText, consentText } from "@/lib/consent";
import { sendSms } from "@/lib/twilio";

export async function POST(request: Request) {
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const body = await request.json().catch(() => null);
  const phone = toE164US(String(body?.phone ?? ""));
  if (!body?.agreed) {
    return NextResponse.json({ error: "Please check the box to agree to receive texts." }, { status: 400 });
  }
  if (!phone) {
    return NextResponse.json({ error: "Please enter a 10-digit US cell phone number." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: district } = await admin
    .from("districts")
    .select("id, name, sms_prefix, twilio_messaging_service_sid, twilio_from_number")
    .eq("slug", String(body.district ?? ""))
    .maybeSingle();
  if (!district) return NextResponse.json({ error: "Unknown district" }, { status: 404 });

  const { data: location } = await admin
    .from("service_locations")
    .select("id, address_line")
    .eq("id", String(body.serviceLocationId ?? ""))
    .eq("district_id", district.id)
    .maybeSingle();
  if (!location) return NextResponse.json({ error: "Unknown address" }, { status: 404 });

  // Upsert the phone; signing up again clears a previous STOP.
  const { data: subscriber, error: subErr } = await admin
    .from("subscribers")
    .upsert({ phone_e164: phone, opted_out_at: null }, { onConflict: "phone_e164" })
    .select("id")
    .single();
  if (subErr || !subscriber) return NextResponse.json({ error: "Could not save" }, { status: 500 });

  const consent = consentText(district.name);
  const { error: sErr } = await admin.from("subscriptions").upsert(
    {
      subscriber_id: subscriber.id,
      service_location_id: location.id,
      consent_at: new Date().toISOString(),
      consent_source: "web_signup",
      consent_text: consent,
    },
    { onConflict: "subscriber_id,service_location_id" },
  );
  if (sErr) return NextResponse.json({ error: "Could not save" }, { status: 500 });

  await audit(
    "public_signup",
    "subscription.created",
    { subscriber_id: subscriber.id, service_location_id: location.id },
    district.id,
  );

  if (isTwilioConfigured()) {
    try {
      await sendSms(district, phone, confirmationText(district.sms_prefix, location.address_line));
    } catch (e) {
      console.error("confirmation text failed", e);
    }
  }

  return NextResponse.json({ ok: true });
}
