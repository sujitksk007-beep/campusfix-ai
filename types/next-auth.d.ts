import "next-auth";
declare module "next-auth" {
  interface User { username: string; role: "student" | "staff" | "admin"; sessionVersion: number; passwordResetRequired?: boolean }
  interface Session { user: { id: string; username: string; role: "student" | "staff" | "admin"; sessionVersion: number; passwordResetRequired: boolean } & DefaultSession["user"] }
}
declare module "next-auth/jwt" {
  interface JWT { uid?: string; username?: string; role?: "student" | "staff" | "admin"; sv?: number; pr?: boolean }
}
import type { DefaultSession } from "next-auth";
