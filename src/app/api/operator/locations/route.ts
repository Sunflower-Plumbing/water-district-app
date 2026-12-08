import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireOperatorFor } from "@/lib/operator";

export async function GET(request: NextRequest) {
  const districtId = request.nextUrl.searchParams.get("district") ?? "";
  const { error } = await requireOperatorFor(districtId);
  if (error) return error;

  const { data, error: dbErr } = await createAdminClient().rpc("locations_geojson", {
    p_district_id: districtId,
  });
  if (dbErr) return NextResponse.json({ error: "Could not load locations" }, { status: 500 });
  return NextResponse.json(data);
}
