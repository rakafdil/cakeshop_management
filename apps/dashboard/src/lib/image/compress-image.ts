export async function compressImageFile(
  file: File,
  opts: { maxWidth?: number; maxHeight?: number; quality?: number; targetBytes?: number } = {},
): Promise<File> {
  const maxWidth = opts.maxWidth ?? 1600;
  const maxHeight = opts.maxHeight ?? 1600;
  const targetBytes = opts.targetBytes ?? 200 * 1024;
  let quality = opts.quality ?? 0.82;

  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(maxWidth / bitmap.width, maxHeight / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context tidak tersedia");
    ctx.drawImage(bitmap, 0, 0, width, height);

    let blob: Blob | null = null;
    for (let i = 0; i < 6; i++) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) break;
      if (blob.size <= targetBytes || quality <= 0.45) break;
      quality -= 0.1;
    }
    if (!blob) throw new Error("Gagal mengompresi gambar");
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}
