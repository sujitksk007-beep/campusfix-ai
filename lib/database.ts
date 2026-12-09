import "server-only";
import { Pool, type PoolClient } from "pg";
import { createHmac, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { rootCertificates } from "node:tls";
import { promisify } from "node:util";
import { SUPABASE_DB_ROOT_CA } from "./supabase-db-ca";
import type { Profile, Role } from "./types";
import { HttpError } from "./http";

const scrypt = promisify(nodeScrypt);
let pool: Pool | undefined;
let cachedRuntimeRole: string | null | undefined;

function resolveRuntimeRole(connectionString: string): string | null {
  const explicit = process.env.CAMPUSFIX_DB_ROLE?.trim();
  if (explicit) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(explicit)) {
      throw new Error("Invalid CAMPUSFIX_DB_ROLE identifier.");
    }
    return explicit;
  }
  const databaseUrl = new URL(connectionString);
  return databaseUrl.username === "campusfix_app" ? null : "authenticated";
}

function getPool() {
  const connectionString = process.env.CAMPUSFIX_DATABASE_URL;
  if (!connectionString) throw new Error("CampusFix database is not configured.");
  if (!pool) {
    const databaseUrl = new URL(connectionString);
    const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
    const isLocal = localHosts.has(databaseUrl.hostname);
    const isSupabaseHost = databaseUrl.hostname.endsWith(".supabase.co") || databaseUrl.hostname.endsWith(".pooler.supabase.com");
    const serverlessDefault = process.env.VERCEL ? 1 : 10;
    cachedRuntimeRole = resolveRuntimeRole(connectionString);
    databaseUrl.searchParams.delete("sslmode");
    databaseUrl.searchParams.delete("sslrootcert");
    pool = new Pool({
      connectionString: databaseUrl.toString(),
      max: Number(process.env.CAMPUSFIX_DB_POOL_MAX || serverlessDefault),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
      ssl: isLocal
        ? false
        : {
            rejectUnauthorized: true,
            ca: isSupabaseHost ? [...rootCertificates, SUPABASE_DB_ROOT_CA] : undefined,
          },
      application_name: "campusfix-next",
    });
  }
  return pool;
}
export async function query<T extends Record<string, unknown> = Record<string, unknown>>(text: string, values: unknown[] = []) {
  return getPool().query<T>(text, values);
}
export type DbIdentity = { id: string; username: string; full_name: string; role: Role; account_status: string; session_version: number; password_reset_required?: boolean };
export async function lookupLogin(username: string) {
  return (await query<DbIdentity & { password_hash: string }>("select * from app.lookup_login($1)", [username.toLowerCase()])).rows[0] ?? null;
}
export async function checkLoginRateLimit(username: string) {
  const secret = process.env.CAMPUSFIX_DB_CONTEXT_SECRET;
  if (!secret) throw new Error("Local database context key is not configured.");
  const key = createHmac("sha256", secret).update(`login:${username}`).digest("hex");
  return (await query<{allowed:boolean}>("select app.allow_login_attempt($1) allowed", [key])).rows[0]?.allowed === true;
}
export async function withIdentity<T>(identity: DbIdentity, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const secret = process.env.CAMPUSFIX_DB_CONTEXT_SECRET;
  if (!secret) throw new Error("Local database context key is not configured.");
  const signature = createHmac("sha256", secret).update(`${identity.id}:${identity.role}:${identity.session_version}`).digest("hex");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    if (cachedRuntimeRole) {
      await client.query(`SET LOCAL ROLE ${cachedRuntimeRole}`);
    }
    await client.query("select app.set_request_context($1,$2,$3,$4)", [identity.id, identity.role, identity.session_version, signature]);
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
export function profileFromIdentity(identity: DbIdentity): Profile {
  return { id: identity.id, username: identity.username, email: null, full_name: identity.full_name, role: identity.role, department: null, phone: null, active: identity.account_status === "ACTIVE", call_enabled: false, staff_hostels: [] };
}
export function normalizeUsername(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "Enter a username.");
  const username = value.normalize("NFKC").trim().toLowerCase();
  const regular = /^[a-z0-9][a-z0-9._-]{2,31}$/.test(username);
  const loginHandle = /^[a-z0-9][a-z0-9._-]{1,31}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(username);
  if (username.length > 64 || (!regular && !loginHandle)) throw new HttpError(400, "Use a 3–32 character username or an email-shaped login name. Login names are not used for email.");
  return username;
}
export function validatePassword(value: unknown): string {
  if (typeof value !== "string" || value.length < 6 || value.length > 128 || /[\u0000-\u001f\u007f]/.test(value)) throw new HttpError(400, "Password must be 6–128 characters.");
  return value;
}
export async function hashPassword(password: string) {
  try { const argon2 = await import("argon2"); return await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 }); }
  catch (error) {
    if (process.env.NODE_ENV === "production") throw error;
    const salt = randomBytes(16); const derived = await scrypt(password, salt, 64) as Buffer;
    return `scrypt-dev$${salt.toString("hex")}$${derived.toString("hex")}`;
  }
}
export async function verifyPassword(password: string, encoded: string) {
  if (encoded.startsWith("$argon2")) { const argon2 = await import("argon2"); return argon2.verify(encoded, password); }
  if (encoded.startsWith("scrypt-dev$")) { const [, saltHex, keyHex] = encoded.split("$"); const actual = await scrypt(password, Buffer.from(saltHex, "hex"), 64) as Buffer; const expected = Buffer.from(keyHex, "hex"); return actual.length === expected.length && timingSafeEqual(actual, expected); }
  return false;
}
export function constantTimeDummyVerify(password: string) {
  return scrypt(password, Buffer.alloc(16, 7), 64);
}
