/**
 * Decode a photo file the way the photo really looks. A phone's camera app usually stores a
 * portrait photo sideways, with a note in the file saying how to turn it. `<img>` follows that note
 * in every browser (createImageBitmap doesn't in all of them, and a sideways face isn't found by
 * the AI cutout). Downscaled to at most `max` pixels on the longest side.
 */
export async function decodePhoto(file: Blob, max = 1280): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return await createImageBitmap(c);
  } finally {
    URL.revokeObjectURL(url);
  }
}
