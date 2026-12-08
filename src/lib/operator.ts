import "server-only";
import { NextResponse } from "next/server";
import { isSupabaseAdminConfigured } from "@/lib/config";
import { getOperator } from "@/lib/supabase/server";

// Returns the operator if they may act for this district, or an error response.
export async function requireOperatorFor(districtId: string) {
  if (!isSupabaseAdminConfigured()) {
    return { error: NextResponse.json({ error: "Not configured" }, { status: 503 }) };
  }
  const op = await getOperator();
  if (!op) return { error: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
  if (!op.districtIds.includes(districtId)) {
    return { error: NextResponse.json({ error: "Not an operator for this district" }, { status: 403 }) };
  }
  return { op };
}

type Geometry = { type: string; coordinates: unknown };

// Accepts a GeoJSON Polygon or MultiPolygon and returns it as a MultiPolygon string.
export function zoneToMultiPolygon(zone: unknown): string | null {
  const g = zone as Geometry | null;
  if (!g || typeof g !== "object" || !Array.isArray(g.coordinates)) return null;
  if (g.type === "Polygon") return JSON.stringify({ type: "MultiPolygon", coordinates: [g.coordinates] });
  if (g.type === "MultiPolygon" && g.coordinates.length > 0) return JSON.stringify(g);
  return null;
}
