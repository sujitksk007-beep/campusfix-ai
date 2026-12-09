import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="auth-page">
      <Link href="/" className="brand">
        <span className="brand-mark">
          <Image src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: "contain", flexShrink: 0 }} />
        </span>
        <span>
          CampusFix<span className="brand-sub">NIT Patna</span>
        </span>
      </Link>
      <div className="auth-layout">
        <section className="auth-intro">
          <span className="auth-intro-eyebrow">Campus issue tracking</span>
          <h1 className="auth-intro-title">{title}</h1>
          <p className="auth-intro-desc">Report hostel or facility problems, follow department updates, and confirm completed repairs.</p>
          <div className="auth-trust">
            <ShieldCheck size={20} strokeWidth={1.5} />
            <span className="auth-trust-text">Private workspace<br /><strong>NIT Patna maintenance records</strong></span>
          </div>
        </section>
        <section className="auth-card-container">
          <div className="auth-card" style={{ maxWidth: "400px", minWidth: 0, width: "100%" }}>{children}</div>
        </section>
      </div>
      <Link className="auth-back-link" href="/"><ArrowLeft size={15} strokeWidth={1.5} /> Back to home</Link>
    </main>
  );
}
