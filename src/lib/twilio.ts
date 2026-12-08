import "server-only";
import twilio from "twilio";
import { twilioConfig } from "@/lib/config";

type District = {
  sms_prefix: string;
  twilio_messaging_service_sid: string | null;
  twilio_from_number: string | null;
};

function client() {
  return twilio(twilioConfig.apiKeySid, twilioConfig.apiKeySecret, {
    accountSid: twilioConfig.accountSid,
  });
}

// Every text starts with the district's name so customers know who it's from,
// and ends with the opt-out line carriers expect.
export function composeBody(district: District, message: string) {
  return `${district.sms_prefix}: ${message.trim()} Reply STOP to opt out.`;
}

export async function sendSms(district: District, intendedTo: string, body: string) {
  // In dev, never text a real person: redirect to the sandbox (Virtual Phone).
  const to = twilioConfig.sandboxTo || intendedTo;
  const sender = district.twilio_messaging_service_sid
    ? { messagingServiceSid: district.twilio_messaging_service_sid }
    : { from: district.twilio_from_number || twilioConfig.defaultFrom };

  const msg = await client().messages.create({ to, body, ...sender });
  return { to, sid: msg.sid, status: msg.status };
}

export function isValidTwilioRequest(
  signature: string,
  url: string,
  params: Record<string, string>,
) {
  if (!twilioConfig.authToken) return false;
  return twilio.validateRequest(twilioConfig.authToken, signature, url, params);
}
