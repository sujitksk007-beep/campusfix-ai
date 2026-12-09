import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  CircleCheck,
  ClipboardList,
  GraduationCap,
  MapPin,
  ShieldCheck,
  Wrench,
} from "lucide-react";

export default function Home() {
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
        <div className="landing-nav-links">
          <Link href="/resolved">Public resolutions</Link>
          <a href="#how-it-works">How it works</a>
          <Link prefetch={false} href="/login" className="button secondary small-button">
            Sign in <ArrowUpRight size={15} strokeWidth={1.5} />
          </Link>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow hero-eyebrow">
            <span className="small-rule" /> NIT Patna hostel &amp; campus maintenance
          </span>
          <h1>Campus repairs tracked from report to proof</h1>
          <p>
            Students submit hostel and facility issues with exact room details and photo evidence. Maintenance teams
            post progress updates and resolution photos until the fix is confirmed.
          </p>
          <div className="hero-actions">
            <Link prefetch={false} href="/login" className="button primary hero-cta">
              Report an issue <ArrowRight size={16} strokeWidth={1.5} />
            </Link>
            <Link href="/resolved" className="button secondary hero-cta">
              Resolved totals
            </Link>
          </div>
          <div className="hero-access">
            <ShieldCheck size={16} strokeWidth={1.5} />
            <span>Verified NIT Patna accounts · Role-scoped work queues</span>
          </div>
        </div>

        <div className="workflow-visual" aria-label="Sample NIT Patna maintenance work order">
          <div className="workflow-top">
            <span className="eyebrow">Work order lifecycle</span>
            <span className="workflow-number">CF-2026-0418</span>
          </div>

          <div className="workflow-ticket-header">
            <div>
              <span className="eyebrow">Hostel maintenance</span>
              <h2>Washbasin supply valve leak</h2>
              <div className="workflow-ticket-meta">
                <span><MapPin size={14} strokeWidth={1.5} /> Aryabhatta · Floor 3 · Room 312</span>
                <span><Building2 size={14} strokeWidth={1.5} /> Housekeeping</span>
              </div>
            </div>
            <span className="badge badge-resolved"><span />Resolved</span>
          </div>

          <div className="workflow-steps">
            <div className="workflow-step">
              <span className="workflow-icon"><ClipboardList size={16} strokeWidth={1.5} /></span>
              <div>
                <span className="step-number">01 · Student report</span>
                <h3>Submitted with room &amp; evidence photo</h3>
                <p>Student attaches hostel, floor, room, and problem photo</p>
              </div>
            </div>
            <div className="workflow-step">
              <span className="workflow-icon"><Wrench size={16} strokeWidth={1.5} /></span>
              <div>
                <span className="step-number">02 · Admin &amp; staff dispatch</span>
                <h3>Approved &amp; updated with ETA</h3>
                <p>Administrator assigns department staff who log progress</p>
              </div>
            </div>
            <div className="workflow-step">
              <span className="workflow-icon is-done"><CircleCheck size={16} strokeWidth={1.5} /></span>
              <div>
                <span className="step-number">03 · Verified fix</span>
                <h3>Closed with staff resolution photo</h3>
                <p>Staff attaches proof photo and repair note for review</p>
              </div>
            </div>
          </div>

          <div className="workflow-foot">
            <span><Check size={15} strokeWidth={1.5} /> Complete audit history on every ticket</span>
            <span className="mono">3 steps</span>
          </div>
        </div>
      </section>

      <section className="campus-strip">
        <span>Campus coverage</span>
        <p>Hostel maintenance</p>
        <span className="strip-dot" />
        <p>Wi-Fi &amp; connectivity</p>
        <span className="strip-dot" />
        <p>Water &amp; electrical</p>
        <span className="strip-dot" />
        <p>Sanitation &amp; civil</p>
      </section>

      <section id="how-it-works" className="landing-features">
        <div className="section-heading">
          <span className="eyebrow">Built for every role at NIT Patna</span>
          <h2>One campus logbook across three workspaces</h2>
        </div>
        <div className="feature-grid">
          <article>
            <GraduationCap size={18} strokeWidth={1.5} />
            <h3>For students</h3>
            <p>Register with your enrollment record, pick the exact hostel floor and room, and track status changes from submission to verification.</p>
            <span>Report, attach evidence, confirm fixes</span>
          </article>
          <article>
            <Wrench size={18} strokeWidth={1.5} />
            <h3>For campus staff</h3>
            <p>Work from a hostel-scoped queue in English or Hindi, post ETAs, and upload completion photos before closing a ticket.</p>
            <span>Clear assignments and photo proof</span>
          </article>
          <article>
            <ShieldCheck size={18} strokeWidth={1.5} />
            <h3>For administrators</h3>
            <p>Review incoming reports, assign eligible staff, inspect resolution notes and proof photos, and manage hostels and accounts.</p>
            <span>Department routing and oversight</span>
          </article>
        </div>
      </section>

      <footer className="landing-footer">
        <span>CampusFix <span className="footer-divider">/</span> NIT Patna</span>
        <span>Hostel &amp; campus maintenance operations</span>
        <Link prefetch={false} href="/login">
          Open workspace <ArrowRight size={15} strokeWidth={1.5} />
        </Link>
      </footer>
    </main>
  );
}
