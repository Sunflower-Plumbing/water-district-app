import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseConfig } from "@/lib/config";

// Client that acts as the signed-in user (row-level security applies).
export async function createUserClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component: cookies are refreshed in proxy.ts.
        }
      },
    },
  });
}

// Client with the secret key: bypasses row-level security. Server routes only,
// and only after checking who is asking.
export function createAdminClient() {
  return createClient(supabaseConfig.url, process.env.SUPABASE_SECRET_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Returns the signed-in user and the district ids they operate, or null.
export async function getOperator() {
  const supabase = await createUserClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return null;
  const { data: rows } = await supabase
    .from("operator_districts")
    .select("district_id")
    .eq("user_id", user.id);
  return { user, districtIds: (rows ?? []).map((r) => r.district_id as string) };
}

export async function audit(
  actor: string,
  action: string,
  details: Record<string, unknown>,
  districtId?: string | null,
) {
  const admin = createAdminClient();
  await admin.from("audit_log").insert({
    actor,
    action,
    details,
    district_id: districtId ?? null,
  });
}
