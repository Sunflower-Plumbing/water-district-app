"use client";

import { useState } from "react";

type Match = { id: string; address_line: string; city: string | null };

export function SignupForm({ districtSlug, consent }: { districtSlug: string; consent: string }) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [location, setLocation] = useState<Match | null>(null);
  const [phone, setPhone] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [status, setStatus] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setStatus("busy");
    const res = await fetch(
      `/api/signup/lookup?district=${encodeURIComponent(districtSlug)}&q=${encodeURIComponent(query)}`,
    );
    const json = await res.json();
    setStatus("idle");
    if (!res.ok) return setError(json.error ?? "Something went wrong.");
    setMatches(json.matches);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!location) return;
    setError("");
    setStatus("busy");
    const res = await fetch("/api/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        district: districtSlug,
        serviceLocationId: location.id,
        phone,
        agreed,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setStatus("idle");
      return setError(json.error ?? "Something went wrong.");
    }
    setStatus("done");
  }

  if (status === "done" && location) {
    return (
      <div className="ok">
        <h2>You&apos;re signed up</h2>
        <p>
          We&apos;ll text {phone} about water service at {location.address_line}. You should get a
          confirmation text shortly.
        </p>
        <button
          onClick={() => {
            setLocation(null);
            setMatches(null);
            setQuery("");
            setAgreed(false);
            setStatus("idle");
          }}
        >
          Add another address
        </button>
      </div>
    );
  }

  if (!location) {
    return (
      <form onSubmit={search} className="stack">
        <label>
          Step 1: Your service address (house number and street)
          <input
            required
            minLength={4}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. 101 Sample Rd"
            autoComplete="street-address"
          />
        </label>
        <button disabled={status === "busy"}>Find my address</button>
        {error && <p className="err">{error}</p>}
        {matches && matches.length === 0 && (
          <p>
            We couldn&apos;t find that address. Check the house number and street, or call the
            district office and we&apos;ll add you.
          </p>
        )}
        {matches && matches.length > 0 && (
          <div className="stack">
            <p>Choose your address:</p>
            {matches.map((m) => (
              <button type="button" key={m.id} className="choice" onClick={() => setLocation(m)}>
                {m.address_line}
                {m.city ? `, ${m.city}` : ""}
              </button>
            ))}
          </div>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="stack">
      <p>
        Address: <strong>{location.address_line}</strong>{" "}
        <button type="button" className="link" onClick={() => setLocation(null)}>
          change
        </button>
      </p>
      <label>
        Step 2: Cell phone number for texts
        <input
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="(620) 555-0123"
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>{consent}</span>
      </label>
      <button disabled={!agreed || status === "busy"}>
        {status === "busy" ? "Signing up…" : "Sign up for text alerts"}
      </button>
      {error && <p className="err">{error}</p>}
    </form>
  );
}
