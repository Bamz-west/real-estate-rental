import sharp from "sharp";

/**
 * Compress an image for property photos.
 * Resizes to max 1920px, converts to WebP at quality 80.
 * Typically reduces file size by 60-80% with no visible quality loss.
 */
export async function compressPropertyImage(buffer: Buffer): Promise<{ data: Buffer; contentType: string; ext: string }> {
  const data = await sharp(buffer)
    .resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  return { data, contentType: "image/webp", ext: "webp" };
}

/**
 * Compress a profile image.
 * Resizes to max 512px (profile images don't need to be large), converts to WebP at quality 85.
 */
export async function compressProfileImage(buffer: Buffer): Promise<{ data: Buffer; contentType: string; ext: string }> {
  const data = await sharp(buffer)
    .resize(512, 512, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();
  return { data, contentType: "image/webp", ext: "webp" };
}
