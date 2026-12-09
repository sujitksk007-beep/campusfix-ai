import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { createServiceClient } from "@/lib/supabase-server";
import { DEPARTMENTS } from "@/lib/priority";

export const dynamic = "force-dynamic";

export default async function ResolvedDashboard() {
  let counts: { department: string; count: number }[] = [];
  let unavailable = false;
  try {
    const db = createServiceClient();
    counts = await Promise.all(DEPARTMENTS.map(async department => {
      const { count, error } = await db.from("complaints")
        .select("id", { count: "exact", head: true })
        .eq("department", department).in("status", ["resolved", "verified"]);
      if (error) throw new Error("Unable to load resolution totals.");
      return { department, count: count ?? 0 };
    }));
  } catch {
    unavailable = true;
  }

  return (
    <main className="landing">
      <nav className="landing-nav" aria-label="Main navigation">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Image src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: "contain", flexShrink: 0 }} />
          </span>
          <span>
            CampusFix<span className="brand-sub">NIT Patna</span>
          </span>
        </Link>
        <Link href="/" className="button secondary small-button">
          <ArrowLeft size={15} strokeWidth={1.5} /> Back to home
        </Link>
      </nav>
      <section className="page-content" style={{ maxWidth: "960px" }}>
        <div className="workspace-header">
          <div>
            <h1>Resolved issues</h1>
            <p>Department resolution totals at NIT Patna. Sign in to inspect reports in your scope.</p>
          </div>
        </div>
        {unavailable ? <p role="status" className="muted">Resolution totals are temporarily unavailable.</p> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
            {counts.map(({ department, count }) => (
              <section className="stat-card" key={department}>
                <span>{department}</span>
                <strong>{count}</strong>
                <small>Resolved or verified</small>
              </section>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
