import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { constantTimeDummyVerify, lookupLogin, normalizeUsername, verifyPassword, checkLoginRateLimit } from "@/lib/database";

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/login" },
  providers: [Credentials({ credentials: { username: {}, password: {} }, async authorize(credentials) {
    try {
      const username = normalizeUsername(credentials?.username);
      const password = typeof credentials?.password === "string" ? credentials.password : "";
      if (!await checkLoginRateLimit(username)) { await constantTimeDummyVerify(password); return null; }
      const user = await lookupLogin(username);
      if (!user || user.account_status !== "ACTIVE" || user.password_reset_required) { await constantTimeDummyVerify(password); return null; }
      if (!await verifyPassword(password, user.password_hash)) return null;
      return { id: user.id, name: user.full_name, username: user.username, role: user.role, sessionVersion: user.session_version, passwordResetRequired: user.password_reset_required } as never;
    } catch { return null; }
  } })],
  callbacks: {
    jwt({ token, user }) {
      if (user) { const identity = user as typeof user & { username: string; role: string; sessionVersion: number; passwordResetRequired?: boolean }; token.uid = identity.id; token.username = identity.username; token.role = identity.role; token.sv = identity.sessionVersion; token.pr = identity.passwordResetRequired; }
      return token;
    },
    session({ session, token }) {
      session.user = { ...session.user, id: String(token.uid ?? ""), username: String(token.username ?? ""), role: String(token.role ?? ""), sessionVersion: Number(token.sv ?? 0), passwordResetRequired: Boolean(token.pr) } as typeof session.user;
      return session;
    },
  },
});
