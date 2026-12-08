import { Suspense } from "react";
import { isSupabaseAdminConfigured, twilioConfig, isTwilioConfigured } from "@/lib/config";
import { createUserClient, getOperator } from "@/lib/supabase/server";
import { NotConfigured } from "@/components/NotConfigured";
import { AlertConsole } from "./AlertConsole";

export const metadata = { title: "Alert console" };

export default function ConsolePage() {
  if (!isSupabaseAdminConfigured()) return <NotConfigured what="Supabase" />;
  return (
    <Suspense fallback={<main className="narrow">Loading…</main>}>
      <ConsoleBody />
    </Suspense>
  );
}

async function ConsoleBody() {
  const op = await getOperator();
  if (!op || op.districtIds.length === 0) {
    return (
      <main className="narrow">
        <h1>No district access</h1>
        <p>You&apos;re signed in, but you haven&apos;t been added as an operator for any district yet.</p>
      </main>
    );
  }

  const supabase = await createUserClient();
  const { data: districts } = await supabase.from("districts").select("id, name, slug").order("name");

  return (
    <AlertConsole
      districts={districts ?? []}
      sandbox={Boolean(twilioConfig.sandboxTo)}
      twilioReady={isTwilioConfigured()}
    />
  );
}
