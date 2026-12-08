import "server-only";
import { randomUUID } from "node:crypto";
import { HttpError } from "./http";
import { createServiceClient } from "./supabase-server";

const BUCKET = process.env.CAMPUSFIX_EVIDENCE_BUCKET?.trim() || "complaint-evidence";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const evidencePath = new RegExp(`^(${UUID})/(${UUID})\\.webp$`, "i");

function validPath(ownerId: string, value: string) {
  if (!new RegExp(`^${UUID}$`, "i").test(ownerId) || !evidencePath.test(value) || value.split("/")[0].toLowerCase() !== ownerId.toLowerCase()) {
    throw new HttpError(400, "Invalid evidence file path.");
  }
  return value;
}

function ownerFromPath(value: string) {
  const match = evidencePath.exec(value);
  if (!match) throw new HttpError(400, "Invalid evidence file path.");
  return match[1];
}

export async function saveCampusEvidence(ownerId: string, bytes: Uint8Array) {
  const path = `${ownerId}/${randomUUID()}.webp`;
  validPath(ownerId, path);
  const { error } = await createServiceClient().storage.from(BUCKET).upload(path, bytes, {
    contentType: "image/webp",
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw new HttpError(503, "Private photo storage is unavailable. Remove the photo to submit a text report.");
  return path;
}

export async function readCampusEvidence(ownerId: string, value: string) {
  const path = validPath(ownerId, value);
  const { data, error } = await createServiceClient().storage.from(BUCKET).download(path);
  if (error) {
    if (error.status === 404 || error.name === "NotFoundError") return null;
    throw new HttpError(503, "Private photo storage is unavailable.");
  }
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

export async function deleteCampusEvidence(ownerId: string, value: string) {
  return deleteCampusEvidenceBatch([validPath(ownerId, value)]);
}

export async function deleteCampusEvidenceBatch(values: string[]) {
  if (!values.length) return;
  const paths = [...new Set(values.map(value => validPath(ownerFromPath(value), value)))];
  const { error } = await createServiceClient().storage.from(BUCKET).remove(paths);
  if (error) throw new HttpError(503, "Private photo deletion failed; cleanup can be retried.");
}
