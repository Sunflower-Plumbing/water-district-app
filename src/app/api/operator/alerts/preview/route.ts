import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireOperatorFor, zoneToMultiPolygon } from "@/lib/operator";
import { formatUS } from "@/lib/phone";

// Who would get this alert: one row per subscribed address inside the zone.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const districtId = String(body?.districtId ?? "");
  const { error } = await requireOperatorFor(districtId);
  if (error) return error;

  const zone = zoneToMultiPolygon(body?.zone);
  if (!zone) return NextResponse.json({ error: "Draw an area on the map first." }, { status: 400 });

  const { data, error: dbErr } = await createAdminClient().rpc("alert_recipients", {
    p_district_id: districtId,
    p_zone_geojson: zone,
  });
  if (dbErr) return NextResponse.json({ error: "Could not compute recipients" }, { status: 500 });

  const rows = (data ?? []) as { address_line: string; phone_e164: string }[];
  return NextResponse.json({
    count: rows.length,
    recipients: rows.map((r) => ({ address: r.address_line, phone: formatUS(r.phone_e164) })),
  });
}
