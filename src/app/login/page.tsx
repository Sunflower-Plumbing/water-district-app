import { isSupabaseConfigured } from "@/lib/config";
import { NotConfigured } from "@/components/NotConfigured";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Operator sign in" };

export default function LoginPage() {
  if (!isSupabaseConfigured()) return <NotConfigured what="Supabase" />;
  return (
    <main className="narrow">
      <h1>Operator sign in</h1>
      <p>Enter your work email. We&apos;ll email you a sign-in link.</p>
      <LoginForm />
    </main>
  );
}
