import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import sharp from "sharp";
import { detectImageType } from "./workflow";

const MAX_BYTES = 512_000;

type UploadDeps = {
  HttpError: new (status: number, message: string) => Error;
  withIdentity: <T>(identity: never, operation: (client: PoolClient) => Promise<T>) => Promise<T>;
  saveCampusEvidence: (ownerId: string, bytes: Uint8Array) => Promise<string>;
  deleteCampusEvidence: (ownerId: string, path: string) => Promise<void>;
};

export async function storeEvidenceUpload(
  request: Request,
  identity: { id: string },
  deps: UploadDeps,
): Promise<string> {
  const { HttpError, withIdentity, saveCampusEvidence, deleteCampusEvidence } = deps;
  let savedPath: string | null = null;
  try {
    const declaredLength = request.headers.get("content-length");
    if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_BYTES + 65_536) {
      throw new HttpError(413, "Photo must be smaller than 512 KB.");
    }
    const reader = request.body?.getReader();
    if (!reader) throw new HttpError(400, "Choose a photo to upload.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES + 65_536) {
        await reader.cancel();
        throw new HttpError(413, "Photo must be smaller than 512 KB.");
      }
      chunks.push(value);
    }
    let form: FormData;
    try {
      form = await new Response(Buffer.concat(chunks), {
        headers: { "Content-Type": request.headers.get("content-type") ?? "" },
      }).formData();
    } catch {
      throw new HttpError(400, "The photo upload is invalid.");
    }
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > MAX_BYTES) {
      throw new HttpError(400, "Choose a JPG, PNG or WebP photo smaller than 512 KB.");
    }
    const input = new Uint8Array(await file.arrayBuffer());
    if (!detectImageType(input)) {
      throw new HttpError(400, "Only JPG, PNG and WebP photos are supported.");
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(
        await sharp(input, { limitInputPixels: 16_000_000, animated: false })
          .rotate()
          .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 85 })
          .toBuffer(),
      );
    } catch {
      throw new HttpError(400, "The photo cannot be decoded safely. Choose another photo.");
    }
    if (bytes.byteLength > MAX_BYTES) {
      throw new HttpError(413, "The processed photo exceeds 512 KB. Choose a smaller photo.");
    }
    savedPath = await saveCampusEvidence(identity.id, bytes);
    await withIdentity(identity as never, async client => {
      const usage = await client.query<{ bytes: string }>(
        "SELECT coalesce(sum(byte_size),0)::text AS bytes FROM app.complaint_attachments WHERE owner_id=$1 AND state <> 'deleted'",
        [identity.id],
      );
      if (Number(usage.rows[0]?.bytes ?? 0) + bytes.byteLength > 10_000_000) {
        throw new HttpError(
          413,
          "Your private evidence storage is full. Remove older photos or submit without a photo.",
        );
      }
      await client.query(
        "INSERT INTO app.complaint_attachments(id,owner_id,storage_path,content_type,byte_size,state,created_at) VALUES($1,$2,$3,'image/webp',$4,'uploaded',now())",
        [randomUUID(), identity.id, savedPath, bytes.byteLength],
      );
    });
    return savedPath;
  } catch (error) {
    if (savedPath) await deleteCampusEvidence(identity.id, savedPath).catch(() => {});
    throw error;
  }
}
