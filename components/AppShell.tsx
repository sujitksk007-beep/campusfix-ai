"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Bell, Building2, CircleHelp, LayoutDashboard, LogOut, Plus, Settings2, ShieldCheck, Users, Wrench, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { api, useApi, type Profile, type Role } from "./api";
import { ErrorMessage, Loading } from "./UI";
import { SignOutContext } from "./SignOutContext";
import packageJson from "../package.json";

const version = packageJson.version;

const emptySubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}

const ProfileContext = createContext<Profile | null>(null);
export const useProfile = () => useContext(ProfileContext);

const navByRole = {
  student: [
    { href: "/student/reports", label: "My reports", icon: LayoutDashboard },
    { href: "/student/new-complaint", label: "Report an issue", icon: Plus },
  ],
  staff: [{ href: "/staff", label: "Work queue", icon: Wrench }, {href:"/staff/issues",label:"Grouped issues",icon:Wrench}],
  admin: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/storage", label: "Evidence storage", icon: ShieldCheck },
    { href: "/admin/issues", label: "Grouped issues", icon: Wrench },
    { href: "/admin/activation", label: "Account activation", icon: Users },
    { href: "/admin/password-resets", label: "Password reset requests", icon: ShieldCheck },
    { href: "/admin/rooms", label: "Blocks & rooms", icon: Building2 },
    { href: "/admin/hostels", label: "Hostels", icon: Building2 },
    { href: "/admin/staff", label: "Staff directory", icon: Users },
    { href: "/admin/users", label: "People & access", icon: ShieldCheck },
    { href: "/admin/settings", label: "Services & priorities", icon: Settings2 },
  ],
};

export function AppShell({ role, children }: { role?: Role; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const providerSignOut = useContext(SignOutContext);
  const identity = useApi<{ profile: Profile }>("/api/me");
  const profile = identity.data?.profile ?? null;
  const inbox = useApi<{ unread: number }>("/api/notifications?summary=1", 60_000);
  const [error, setError] = useState("");
  const unread = inbox.data?.unread ?? 0;
  const [signingOut, setSigningOut] = useState(false);
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();

  useEffect(() => {
    if (identity.errorStatus === 401) router.replace("/login");
    if (profile && role && profile.role !== role) router.replace(`/${profile.role}`);
  }, [identity.errorStatus, profile, role, router]);

  async function logout() {
    setSigningOut(true);
    setError("");
    try {
      if (providerSignOut) await providerSignOut();
      else await api("/api/auth/logout", { method: "POST" });
      window.dispatchEvent(new Event("campusfix:session"));
      router.replace("/login");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign out failed. Please try again.");
      setSigningOut(false);
    }
  }

  if (!profile)
    return (
      <main className="guard-page">
        <Link href="/" className="brand">
          <span className="brand-mark" style={{ background: "transparent", padding: 0 }}>
            <Image src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: "contain", flexShrink: 0 }} />
          </span>
          CampusFix
        </Link>
        {error || identity.error ? (
          <>
            <ErrorMessage message={error || identity.error} />
            <Link className="button secondary" href="/login">
              Return to sign in
            </Link>
          </>
        ) : (
          <Loading message="Verifying your access…" />
        )}
      </main>
    );

  const name = profile.full_name || profile.email?.split("@")[0] || "User";

  return (
    <ProfileContext.Provider value={profile}>
      <div className="app-shell">
        <a className="skip-link" href="#workspace">
          Skip to content
        </a>
        <aside className="sidebar">
          <Link href={`/${profile.role}`} className="brand">
            <span className="brand-mark" style={{ background: "transparent", padding: 0 }}>
              <Image src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: "contain", flexShrink: 0 }} />
            </span>
            <span>
              CampusFix<span className="brand-sub">NIT Patna</span>
            </span>
          </Link>
          <div className="role-label">
            {profile.role === "admin"
              ? "Administration"
              : profile.role === "staff"
              ? "Campus operations"
              : "Student workspace"}
          </div>
          <nav className="side-nav" aria-label="Workspace navigation">
            {[...navByRole[profile.role], { href: "/notifications", label: "Notifications", icon: Bell }, { href: "/account", label: "Account & password", icon: Settings2 }].map(
              ({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className={`nav-item ${pathname === href ? "active" : ""}`}
                >
                  <Icon size={16} strokeWidth={1.5} />
                  <span>{label}</span>
                  {href === "/notifications" && unread > 0 && (
                    <b className="nav-count">{unread > 99 ? "99+" : unread}</b>
                  )}
                </Link>
              )
            )}
          </nav>
          <div className="sidebar-bottom">
            <div className="workspace-note">
              <ShieldCheck size={16} strokeWidth={1.5} />
              <span>
                Verified campus
                <br />
                workspace
              </span>
            </div>
            <button className="nav-item logout-button" onClick={logout} disabled={signingOut}>
              <LogOut size={16} strokeWidth={1.5} />
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </aside>
        <div className="main-area">
          <header className="topbar">
            <div className="topbar-location">
              <span>NIT Patna</span>
              <span className="topbar-slash">/</span>
              <strong>
                {profile.role === "admin"
                  ? "Administration"
                  : profile.role === "staff"
                  ? "Campus operations"
                  : "Student workspace"}
              </strong>
            </div>
            <div className="topbar-right">
              {mounted && (
                <button
                  className="icon-button theme-toggle-btn"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  aria-label="Toggle theme"
                >
                  {theme === "dark" ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
                </button>
              )}
              <Link
                href="/notifications"
                className="icon-button"
                aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
              >
                <Bell size={16} strokeWidth={1.5} />
                {unread > 0 && <span className="dot" />}
              </Link>
              <span className="avatar" title={profile.email || undefined}>
                {name.charAt(0).toUpperCase()}
              </span>
              <div className="user-name">
                <strong>{name}</strong>
                <span>{profile.role}</span>
              </div>
              <button
                className="icon-button mobile-logout"
                onClick={logout}
                disabled={signingOut}
                aria-label="Sign out"
              >
                <LogOut size={16} strokeWidth={1.5} />
              </button>
            </div>
          </header>
          <label className="mobile-navigation">Navigate<select aria-label="Workspace navigation" value={pathname} onChange={e=>router.push(e.target.value)}><option value={pathname}>Current page</option>{[...navByRole[profile.role],{href:"/notifications",label:"Notifications"},{href:"/account",label:"Account"}].filter(item=>item.href!==pathname).map(item=><option key={item.href} value={item.href}>{item.label}</option>)}</select></label>
          <main id="workspace" className="page-content">
            {error && <ErrorMessage message={error} />} {children}
          </main>
          <footer className="workspace-footer">
            <span>CampusFix · NIT Patna · v{version}</span>
            <span>
              <CircleHelp size={13} /> Report immediate danger to campus security directly.
            </span>
          </footer>
        </div>
      </div>
    </ProfileContext.Provider>
  );
}
