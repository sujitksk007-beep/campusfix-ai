import { AlertCircle, Inbox, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
export function Loading({ message = "Loading your workspace…" }: { message?: string }) { return <div className="loading-state" role="status"><LoaderCircle size={22} className="spin"/><span>{message}</span></div>; }
export function ErrorMessage({ message, retry }: { message: string; retry?: () => void }) { return <div className="notice error-notice" role="alert"><AlertCircle size={18}/><div>{message}{retry && <button className="text-button" onClick={retry}>Try again</button>}</div></div>; }
export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) { return <div className="empty-state"><span className="empty-icon"><Inbox size={26}/></span><h3>{title}</h3><p>{description}</p>{action}</div>; }
export function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: ReactNode }) { return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1><p>{description}</p></div>{action}</div>; }
