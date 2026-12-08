import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <main style={{
      minHeight: "100vh",
      background: "#000",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      color: "#fff",
      fontFamily: "'Inter', sans-serif",
      gap: "1.5rem",
      textAlign: "center",
      padding: "2rem"
    }}>
      <Link href="/" style={{ display: "flex", alignItems: "center", gap: "10px", color: "#E50914", fontSize: "24px", fontFamily: "'Bebas Neue', sans-serif", letterSpacing: "2px", textDecoration: "none" }}>
        <span style={{ background: "transparent", borderRadius: "8px", padding: "6px", display: "grid", placeItems: "center" }}><Image src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: "contain", flexShrink: 0 }} /></span>
        CampusFix
      </Link>
      <div style={{ fontSize: "120px", fontFamily: "'Bebas Neue', sans-serif", color: "#E50914", lineHeight: 1 }}>404</div>
      <h1 style={{ fontSize: "2rem", fontFamily: "'Bebas Neue', sans-serif", margin: 0 }}>Page Not Found</h1>
      <p style={{ color: "#808080", maxWidth: "380px", lineHeight: 1.6, margin: 0 }}>
        This page doesn&apos;t exist or you don&apos;t have access to it. Please sign in first.
      </p>
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", justifyContent: "center", marginTop: "0.5rem" }}>
        <Link href="/" style={{ background: "#E50914", color: "#fff", borderRadius: "4px", padding: "11px 24px", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "8px", textDecoration: "none" }}>
          <ArrowLeft size={16} /> Go Home
        </Link>
        <Link href="/login" style={{ background: "#141414", color: "#fff", border: "1px solid #2a2a2a", borderRadius: "4px", padding: "11px 24px", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "8px", textDecoration: "none" }}>
          Sign In
        </Link>
      </div>
    </main>
  );
}
