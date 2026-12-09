import readline from "node:readline/promises";
import process from "node:process";
import { readFileSync } from "node:fs";
import { rootCertificates } from "node:tls";
import pg from "pg";
import argon2 from "argon2";

function askHidden(label) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error("Run this command in an interactive local terminal."));
    process.stdout.write(label);
    let value = "";
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const cleanup = () => { stdin.setRawMode(false); stdin.pause(); stdin.removeListener("data", onData); process.stdout.write("\n"); };
    const onData = key => {
      if (key === "\u0003") { cleanup(); reject(new Error("Cancelled.")); }
      else if (key === "\r" || key === "\n") { cleanup(); resolve(value); }
      else if (key === "\u007f" || key === "\b") value = value.slice(0, -1);
      else if (key >= " ") value += key;
    };
    stdin.on("data", onData);
  });
}

const connectionString = process.env.CAMPUSFIX_BOOTSTRAP_DATABASE_URL || process.env.CAMPUSFIX_DATABASE_URL;
if (!connectionString) throw new Error("CAMPUSFIX_BOOTSTRAP_DATABASE_URL is not configured.");
const url = new URL(connectionString);
const localHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const isLocal = localHosts.has(url.hostname);
const isSupabaseHost = url.hostname.endsWith(".supabase.co") || url.hostname.endsWith(".pooler.supabase.com");
const allowedUser = url.username === "campusfix_bootstrap" || url.username === "postgres" || /^postgres\.[a-z0-9]+$/i.test(url.username);
if ((!isLocal && !isSupabaseHost) || !/^\/[a-z0-9_]{1,40}$/i.test(url.pathname) || !allowedUser) {
  throw new Error("Operator recovery requires a valid local or Supabase PostgreSQL connection URL.");
}

const prompts = readline.createInterface({ input: process.stdin, output: process.stdout });
const username = (await prompts.question("Existing Admin username: ")).trim().toLowerCase();
prompts.close();
const regularUsername = /^[a-z0-9][a-z0-9._-]{2,31}$/.test(username);
const emailShapedUsername = /^[a-z0-9][a-z0-9._-]{1,31}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(username);
if (username.length > 64 || (!regularUsername && !emailShapedUsername)) throw new Error("Enter a permitted CampusFix login name.");
const password = await askHidden("New Admin password (6-128 characters): ");
const confirm = await askHidden("Confirm new password: ");
if (password.length < 6 || password.length > 128 || password !== confirm) throw new Error("Passwords do not meet requirements or do not match.");

const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
url.searchParams.delete("sslmode");
url.searchParams.delete("sslrootcert");
const ssl = isLocal
  ? false
  : {
      rejectUnauthorized: true,
      ca: isSupabaseHost
        ? [...rootCertificates, readFileSync(new URL("../db/supabase/prod-ca-2021.crt", import.meta.url), "utf8")]
        : undefined,
    };
const pool = new pg.Pool({ connectionString: url.toString(), max: 1, ssl });
try {
  await pool.query("BEGIN");
  await pool.query("select app.operator_recover_last_admin($1,$2)", [username,passwordHash]);
  await pool.query("COMMIT");
  process.stdout.write("Last active Admin password updated. Existing sessions were invalidated.\n");
} catch {
  await pool.query("ROLLBACK").catch(() => {});
  throw new Error("Operator recovery failed. Verify that this is the sole active Admin and retry through the local procedure.");
} finally { await pool.end(); }
