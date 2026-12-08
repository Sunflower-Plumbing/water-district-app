import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseAdminConfigured } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/server";

// Public address lookup for sign-up. Requires a house number plus part of the
// street so the district's address list can't be browsed, and caps results.
export async function GET(request: NextRequest) {
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const slug = request.nextUrl.searchParams.get("district") ?? "";
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (q.length < 4 || !/^\d+\s+\S+/.test(q)) {
    return NextResponse.json(
      { error: "Please enter your house number and street name." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: district } = await admin.from("districts").select("id").eq("slug", slug).maybeSingle();
  if (!district) return NextResponse.json({ error: "Unknown district" }, { status: 404 });

  const pattern = `${q.replace(/[%_\\]/g, "")}%`;
  const { data, error } = await admin
    .from("service_locations")
    .select("id, address_line, city")
    .eq("district_id", district.id)
    .ilike("address_line", pattern)
    .order("address_line")
    .limit(5);
  if (error) return NextResponse.json({ error: "Lookup failed" }, { status: 500 });

  return NextResponse.json({ matches: data });
}
