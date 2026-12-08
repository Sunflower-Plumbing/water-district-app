export function NotConfigured({ what }: { what: string }) {
  return (
    <main className="narrow">
      <h1>Almost there</h1>
      <p>
        {what} isn&apos;t connected to this deployment yet. Add its environment variables in the
        Vercel project settings (see the README), then redeploy.
      </p>
    </main>
  );
}
