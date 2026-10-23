import Link from "next/link";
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
    <main className="landing" style={{ minHeight: "100vh", padding: "2rem" }}>
      <nav className="landing-nav" aria-label="Main navigation">
        <Link href="/" className="brand">CampusFix · NIT Patna</Link>
        <Link href="/" className="button secondary">Back to Home</Link>
      </nav>
      <section style={{ maxWidth: "900px", margin: "3rem auto" }}>
        <h1>Resolved Issues</h1>
        <p>Campus resolution totals by department. Sign in to see the details of reports you can access.</p>
        {unavailable ? <p role="status">Resolution totals are temporarily unavailable.</p> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem", marginTop: "2rem" }}>
            {counts.map(({ department, count }) => (
              <section className="card" key={department}>
                <h2 style={{ fontSize: "1.1rem" }}>{department}</h2>
                <p style={{ fontSize: "2rem", fontWeight: 700 }}>{count}</p>
                <p>Resolved or verified</p>
              </section>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
