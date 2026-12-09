import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <main className="guard-page">
      <Link href="/" className="brand">
        <span className="brand-mark">
          <Image src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: "contain", flexShrink: 0 }} />
        </span>
        <span>
          CampusFix<span className="brand-sub">NIT Patna</span>
        </span>
      </Link>
      <div className="not-found-code">404</div>
      <h1>Page not found</h1>
      <p className="muted" style={{ maxWidth: "400px", lineHeight: 1.6, margin: 0 }}>
        This page does not exist or requires workspace sign-in
      </p>
      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", justifyContent: "center" }}>
        <Link href="/" className="button primary">
          <ArrowLeft size={16} strokeWidth={1.5} /> Go home
        </Link>
        <Link href="/login" className="button secondary">
          Sign in
        </Link>
      </div>
    </main>
  );
}
