import { isSupabaseAdminConfigured } from "@/lib/config";
import { audit, createAdminClient } from "@/lib/supabase/server";
import { isValidTwilioRequest } from "@/lib/twilio";

// Twilio posts here when someone texts a district number.
// Set this URL as the number's (or Messaging Service's) incoming-message webhook.
const STOP = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE"]);
const START = new Set(["START", "YES", "UNSTOP"]);
const HELP = new Set(["HELP", "INFO"]);

function twiml(message?: string) {
  const inner = message
    ? `<Message>${message.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!)}</Message>`
    : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    headers: { "content-type": "text/xml" },
  });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => (params[k] = String(v)));

  // Twilio signs the exact URL it called. PUBLIC_BASE_URL lets us match it when
  // the app sits behind a proxy that rewrites the host.
  const reqUrl = new URL(request.url);
  const signedUrl = process.env.PUBLIC_BASE_URL
    ? `${process.env.PUBLIC_BASE_URL.replace(/\/$/, "")}${reqUrl.pathname}${reqUrl.search}`
    : request.url;
  const signature = request.headers.get("x-twilio-signature") ?? "";
  if (!isValidTwilioRequest(signature, signedUrl, params)) {
    return new Response("Invalid signature", { status: 403 });
  }
  if (!isSupabaseAdminConfigured()) return twiml();

  const from = params.From ?? "";
  const to = params.To ?? "";
  const text = (params.Body ?? "").trim();
  const word = text.toUpperCase().replace(/[^A-Z]/g, "");
  const kind = STOP.has(word) ? "stop" : START.has(word) ? "start" : HELP.has(word) ? "help" : "report";

  const admin = createAdminClient();
  const { data: district } = await admin
    .from("districts")
    .select("id, name, sms_prefix")
    .eq("twilio_from_number", to)
    .maybeSingle();

  const { error: insErr } = await admin.from("inbound_messages").insert({
    district_id: district?.id ?? null,
    from_phone: from,
    to_phone: to,
    body: text,
    kind,
    twilio_sid: params.MessageSid ?? null,
  });
  // A duplicate MessageSid means Twilio retried; we've already handled it.
  if (insErr?.code === "23505") return twiml();

  if (kind === "stop" || kind === "start") {
    await admin
      .from("subscribers")
      .update({ opted_out_at: kind === "stop" ? new Date().toISOString() : null })
      .eq("phone_e164", from);
    await audit("twilio_inbound", `subscriber.${kind}`, { phone: from }, district?.id);
    // Twilio's built-in opt-out handling sends the STOP/START reply.
    return twiml();
  }
  if (kind === "help") return twiml();

  await audit("twilio_inbound", "report.received", { phone: from }, district?.id);
  const prefix = district?.sms_prefix ?? "Water district";
  return twiml(`${prefix}: Thanks, we got your message and will look into it. For emergencies call 911.`);
}
