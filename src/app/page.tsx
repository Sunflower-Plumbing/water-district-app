import Link from "next/link";

export default function Home() {
  return (
    <main className="narrow">
      <h1>Water District Alerts</h1>
      <p>Text alerts about water service, and a way to report problems.</p>
      <ul className="links">
        <li>
          <Link href="/signup/district-7">Customer sign-up (District 7 sample)</Link>
        </li>
        <li>
          <Link href="/console">Operator console</Link>
        </li>
      </ul>
    </main>
  );
}
