/**
 * @file shrinkPhoto.ts
 * @description Makes a photo smaller before it is uploaded. A phone photo weighs 3 to 8 MB,
 * which on mobile data takes longer to send than to analyse; the text stays readable with
 * a fraction of that. Redrawing it also drops its metadata (where and when it was taken).
 */

/** Longest side, in pixels: a product or label, and a menu page (much smaller print). */
export const SCAN_PHOTO_SIDE = 2048;
export const MENU_PHOTO_SIDE = 3072;

/** Below this, sending it as it is takes less than redrawing it would save. */
const SMALL_ENOUGH_BYTES = 700_000;
const JPEG_QUALITY = 0.88;

/** The photo resized, or the original when it is already small, not a photo, or cannot be read here. */
export async function shrinkPhoto(file: File, longestSide: number): Promise<File> {
  if (!/^image\/(?:jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size <= SMALL_ENOUGH_BYTES) return file;
  if (typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    // A transparent PNG would turn black as a JPEG.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    // For example HEIC outside Safari: the server reads the original.
    return file;
  } finally {
    bitmap?.close();
  }
}
