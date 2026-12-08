import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isSupabaseAdminConfigured } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/server";
import { consentText } from "@/lib/consent";
import { NotConfigured } from "@/components/NotConfigured";
import { SignupForm } from "./SignupForm";

export default function SignupPage({
  params,
}: {
  params: Promise<{ district: string }>;
}) {
  if (!isSupabaseAdminConfigured()) return <NotConfigured what="Supabase" />;
  return (
    <Suspense fallback={<main className="narrow">Loading…</main>}>
      <SignupBody params={params} />
    </Suspense>
  );
}

async function SignupBody({ params }: { params: Promise<{ district: string }> }) {
  const { district: slug } = await params;

  const { data: district } = await createAdminClient()
    .from("districts")
    .select("slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!district) notFound();

  return (
    <main className="narrow large-text">
      <h1>Get text alerts from {district.name}</h1>
      <p>
        Sign up to get a text when there&apos;s a water outage, boil advisory, or other news about
        water service at your address. You can sign up a phone for more than one address, for
        example a parent&apos;s home.
      </p>
      <SignupForm
        districtSlug={district.slug}
        consent={consentText(district.name)}
      />
    </main>
  );
}
