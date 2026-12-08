import Link from "next/link";
import { ShieldCheck } from "lucide-react";
export function AuthFrame({title,children}:{title:string;children:React.ReactNode}) {
  return <main className="auth-page"><Link href="/" className="brand">CampusFix <span className="brand-sub">NIT PATNA</span></Link>
    <div className="auth-layout"><section className="auth-intro"><span className="auth-intro-eyebrow">YOUR CAMPUS, CARED FOR.</span>
      <h1 className="auth-intro-title">{title}</h1><p className="auth-intro-desc">One place to report an issue, follow its progress, and move on with your day.</p>
      <div className="auth-trust"><ShieldCheck size={24}/><span className="auth-trust-text">Private workspace.<br/><strong>Campus issue tracking.</strong></span></div>
    </section><section className="auth-card-container"><div style={{maxWidth:"400px",minWidth:0,width:"100%"}}>{children}</div></section></div>
    <Link className="auth-back-link" href="/">Back to home</Link></main>;
}
