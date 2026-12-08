import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { HttpError } from "./http";

const relativePath = (ownerId: string, value: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(ownerId) || !new RegExp(`^${ownerId}/[0-9a-f-]{36}\\.webp$`, "i").test(value)) {
    throw new HttpError(400, "Invalid evidence file path.");
  }
  return value;
};

function storageTarget(ownerId: string, value: string) {
  const root = process.env.CAMPUSFIX_STORAGE_DIR?.trim();
  if (!root) throw new HttpError(503, "Private photo storage is not configured. Remove the photo to submit a text report.");
  const clean = relativePath(ownerId, value);
  const base = resolve(root);
  const target = resolve(base, clean);
  if (!target.startsWith(base + sep)) throw new HttpError(400, "Invalid evidence file path.");
  return { base, target, clean };
}

export async function saveCampusEvidence(ownerId: string, bytes: Uint8Array) {
  const name = `${randomUUID()}.webp`;
  const value = `${ownerId}/${name}`;
  const { base, target } = storageTarget(ownerId, value);
  await mkdir(resolve(base, ownerId), { recursive: true, mode: 0o700 });
  await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  return value;
}

export async function readCampusEvidence(ownerId: string, value: string) {
  const { target } = storageTarget(ownerId, value);
  try { return await readFile(target); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteCampusEvidence(ownerId: string, value: string) {
  const { target } = storageTarget(ownerId, value);
  await unlink(target).catch(error => { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; });
}
