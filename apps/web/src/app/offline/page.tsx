import Link from "next/link";
import { UniversityBrand } from "../university-brand";

export default function OfflinePage() {
  return (
    <main className="offline-page">
      <UniversityBrand className="offline-brand" />
      <p className="eyebrow">GOU Attendance</p>
      <h1>You’re offline</h1>
      <p>
        This page is available without a connection. Reconnect to load your
        account and class information.
      </p>
      <Link className="button button-primary" href="/">
        Try again
      </Link>
    </main>
  );
}
