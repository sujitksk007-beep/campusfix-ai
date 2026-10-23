/** Canvas re-encoding removes EXIF/GPS; the preview is the exact file uploaded. */
export async function compressPhoto(input: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(input.type) || input.size > 20 * 1024 * 1024) throw new Error("Choose a supported photo under 20 MB.");
  let bitmap:ImageBitmap;
  try{bitmap=await createImageBitmap(input);}catch{throw new Error("This browser cannot decode this photo. On iPhone, choose Most Compatible (JPEG) in Camera settings, export as JPEG, or submit text only.");}
  try {
    if (bitmap.width * bitmap.height > 40_000_000) throw new Error("This image is too large to process safely.");
    const ratio = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio)); canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Photo processing is unavailable. Submit without a photo.");
    ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encode = (quality: number) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Unable to compress this photo.")), "image/webp", quality));
    let blob = await encode(.86);
    for (const quality of [.76, .66]) { if (blob.size <= 200_000) break; blob = await encode(quality); }
    if (blob.size > 512_000) throw new Error("Photo is still too large. Choose a smaller image or submit without a photo.");
    return new File([blob], blob.type === "image/webp" ? "evidence.webp" : "evidence.png", { type: blob.type });
  } finally { bitmap.close(); }
}
