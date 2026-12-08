import { NextResponse } from "next/server";
import { isTwilioConfigured, twilioConfig } from "@/lib/config";
import { audit, createAdminClient } from "@/lib/supabase/server";
import { requireOperatorFor, zoneToMultiPolygon } from "@/lib/operator";
import { composeBody, sendSms } from "@/lib/twilio";

type Recipient = {
  subscription_id: string;
  service_location_id: string;
  address_line: string;
  phone_e164: string;
};

// Send an alert to every subscribed address inside the drawn zone. One text per
// address: a phone subscribed to two addresses in the zone gets two texts.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const districtId = String(body?.districtId ?? "");
  const { op, error } = await requireOperatorFor(districtId);
  if (error) return error;

  if (!isTwilioConfigured()) {
    return NextResponse.json({ error: "Twilio isn't connected yet." }, { status: 503 });
  }
  const message = String(body?.message ?? "").trim();
  if (!message) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  const zone = zoneToMultiPolygon(body?.zone);
  if (!zone) return NextResponse.json({ error: "Draw an area on the map first." }, { status: 400 });

  const admin = createAdminClient();
  const { data: district } = await admin
    .from("districts")
    .select("id, sms_prefix, twilio_messaging_service_sid, twilio_from_number")
    .eq("id", districtId)
    .single();
  if (!district) return NextResponse.json({ error: "Unknown district" }, { status: 404 });

  const fullBody = composeBody(district, message);

  const { data: alertId, error: aErr } = await admin.rpc("create_alert", {
    p_district_id: districtId,
    p_created_by: op.user.id,
    p_body: fullBody,
    p_zone_geojson: zone,
  });
  if (aErr || !alertId) return NextResponse.json({ error: "Could not save alert" }, { status: 500 });
  const alert = { id: alertId as string };

  const { data: recips } = await admin.rpc("alert_recipients", {
    p_district_id: districtId,
    p_zone_geojson: zone,
  });
  const recipients = (recips ?? []) as Recipient[];

  let sent = 0;
  let failed = 0;
  for (const r of recipients) {
    try {
      const res = await sendSms(district, r.phone_e164, fullBody);
      await admin.from("alert_deliveries").insert({
        alert_id: alert.id,
        subscription_id: r.subscription_id,
        service_location_id: r.service_location_id,
        intended_phone: r.phone_e164,
        to_phone: res.to,
        twilio_sid: res.sid,
        status: res.status,
      });
      sent++;
    } catch (e) {
      const code = (e as { code?: number | string }).code;
      await admin.from("alert_deliveries").insert({
        alert_id: alert.id,
        subscription_id: r.subscription_id,
        service_location_id: r.service_location_id,
        intended_phone: r.phone_e164,
        to_phone: twilioConfig.sandboxTo || r.phone_e164,
        status: "failed",
        error_code: code != null ? String(code) : "unknown",
      });
      failed++;
    }
  }

  const status = recipients.length > 0 && failed === recipients.length ? "failed" : "sent";
  await admin.from("alerts").update({ status, sent_at: new Date().toISOString() }).eq("id", alert.id);
  await audit(
    op.user.id,
    "alert.sent",
    { alert_id: alert.id, recipients: recipients.length, sent, failed, sandbox: Boolean(twilioConfig.sandboxTo) },
    districtId,
  );

  return NextResponse.json({
    alertId: alert.id,
    recipients: recipients.length,
    sent,
    failed,
    sandbox: Boolean(twilioConfig.sandboxTo),
  });
}
