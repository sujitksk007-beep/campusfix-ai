import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/http";
import { databaseError } from "@/lib/validation";
import { detectImageType } from "@/lib/workflow";
import { PHOTO_UNAVAILABLE } from "@/lib/zero-cost";
import sharp from "sharp";

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { profile, db } = await requireUser(["student"]);
    const limit = 512000;
    const reader = req.body?.getReader();
    if (!reader) throw new HttpError(400, "Choose a photo to upload.");
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit + 65536) { await reader.cancel(); throw new HttpError(413, "Photo must be smaller than 512 KB."); }
      chunks.push(value);
    }
    let form: FormData;
    try { form = await new Response(Buffer.concat(chunks), { headers: { "Content-Type": req.headers.get("content-type") ?? "" } }).formData(); }
    catch { throw new HttpError(400, "The photo upload is invalid."); }
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > limit) throw new HttpError(400, "Choose a JPG, PNG or WebP photo smaller than 512 KB.");
    let bytes = new Uint8Array(await file.arrayBuffer());
    if (!detectImageType(bytes)) throw new HttpError(400, "Only JPG, PNG and WebP photos are supported.");
    try {
      const clean = await sharp(bytes, { limitInputPixels: 16_000_000, animated: false }).rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
      bytes = new Uint8Array(clean);
    } catch { throw new HttpError(400, "The photo cannot be decoded safely. Choose another image."); }
    if (bytes.byteLength > limit) throw new HttpError(413, "The processed photo exceeds 512 KB. Choose a smaller photo.");
    const extension = "webp";
    const path = `${profile.id}/${crypto.randomUUID()}.${extension}`;
    const contentType = "image/webp";
    // Record intent first: interrupted storage requests remain discoverable by cleanup.
    const { error: recordError } = await db.rpc("reserve_evidence", { p_owner: profile.id, p_path: path, p_type: contentType, p_bytes: bytes.byteLength });
    if (recordError?.code === "P0507") throw new HttpError(507, PHOTO_UNAVAILABLE);
    if (recordError?.code === "P0429") throw new HttpError(429, "Too many uploads. Wait ten minutes or submit without a photo.");
    databaseError(recordError);
    const { error } = await db.storage.from("complaint-evidence").upload(path, bytes, { contentType, upsert: false });
    databaseError(error);
    return NextResponse.json({ path }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
