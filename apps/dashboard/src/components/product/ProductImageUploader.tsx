import { ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/app-shell";
import { resolveApiAssetUrl } from "@/lib/api";
import { productsApi } from "@/lib/endpoints/products";

interface ProductImageUploaderProps {
  productName: string;
  imageUrls: string[];
  onChange: (nextUrls: string[]) => void;
  onUploadingChange: (isUploading: boolean) => void;
}

export function ProductImageUploader({
  productName,
  imageUrls,
  onChange,
  onUploadingChange,
}: ProductImageUploaderProps) {
  const [uploadingCount, setUploadingCount] = useState(0);
  const [pendingPreviews, setPendingPreviews] = useState<Array<{ id: string; url: string }>>([]);
  const previewUrlsRef = useRef<string[]>([]);

  const isUploading = uploadingCount > 0;

  useEffect(() => {
    onUploadingChange(isUploading);
  }, [isUploading, onUploadingChange]);

  // Cleanup memory object URLs hanya saat komponen di-unmount
  useEffect(() => {
    return () => {
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
    };
  }, []);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const uploadItems = Array.from(files).map((file) => {
      const objectUrl = URL.createObjectURL(file);
      previewUrlsRef.current.push(objectUrl);
      return { id: crypto.randomUUID(), file, url: objectUrl };
    });

    setPendingPreviews((prev) => [...prev, ...uploadItems.map(({ id, url }) => ({ id, url }))]);
    setUploadingCount((count) => count + uploadItems.length);

    let successCount = 0;
    const newlyUploadedUrls: string[] = [];

    await Promise.all(
      uploadItems.map(async ({ id, file, url }) => {
        try {
          const uploaded = await productsApi.uploadImage(file);
          newlyUploadedUrls.push(uploaded.url);
          successCount += 1;
        } catch (err) {
          toast.error((err as Error).message || `Gagal mengupload ${file.name}`);
        } finally {
          setPendingPreviews((prev) => prev.filter((item) => item.id !== id));
          URL.revokeObjectURL(url);
          setUploadingCount((count) => Math.max(0, count - 1));
        }
      }),
    );

    if (newlyUploadedUrls.length > 0) {
      onChange([...imageUrls, ...newlyUploadedUrls]);
    }
    if (successCount > 0) {
      toast.success(`${successCount} gambar berhasil diupload ke katalog`);
    }
  };

  const setPrimaryImage = (targetIndex: number) => {
    if (targetIndex <= 0) return;
    const nextUrls = [...imageUrls];
    const [selectedUrl] = nextUrls.splice(targetIndex, 1);
    if (selectedUrl) nextUrls.unshift(selectedUrl);
    onChange(nextUrls);
    toast.success("Foto utama diubah");
  };

  const removeImage = (targetIndex: number) => {
    onChange(imageUrls.filter((_, idx) => idx !== targetIndex));
  };

  return (
    <Field
      label="Foto produk"
      hint="Bisa pilih beberapa gambar sekaligus (JPG, PNG, WebP, GIF maks 5 MB/file)."
    >
      <div className="space-y-3">
        {(imageUrls.length > 0 || pendingPreviews.length > 0) && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {imageUrls.map((url, idx) => {
              const resolvedSrc = resolveApiAssetUrl(url) ?? url;
              const isPrimary = idx === 0;

              return (
                <div
                  key={`${url}-${idx}`}
                  className={`relative overflow-hidden rounded-2xl border bg-muted ${
                    isPrimary ? "ring-2 ring-primary" : ""
                  }`}
                >
                  <img
                    src={resolvedSrc}
                    alt={`${productName || "Produk"} ${idx + 1}`}
                    onClick={() => !isPrimary && setPrimaryImage(idx)}
                    className={`h-32 w-full object-cover ${!isPrimary ? "cursor-pointer" : ""}`}
                  />
                  {isPrimary ? (
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-sm">
                      <Star className="h-3 w-3 fill-current" /> Foto utama
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPrimaryImage(idx)}
                      className="absolute bottom-1.5 left-1.5 right-1.5 inline-flex items-center justify-center gap-1 rounded-xl bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground shadow-sm backdrop-blur transition hover:bg-background"
                    >
                      <Star className="h-3 w-3" /> Jadikan utama
                    </button>
                  )}
                  <button
                    type="button"
                    title="Hapus foto"
                    onClick={() => removeImage(idx)}
                    className="absolute right-1.5 top-1.5 inline-flex items-center justify-center rounded-full bg-background/90 p-1.5 text-destructive shadow-sm backdrop-blur"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}

            {pendingPreviews.map((item) => (
              <div
                key={item.id}
                className="relative overflow-hidden rounded-2xl border bg-muted opacity-75"
              >
                <img src={item.url} alt="Mengupload..." className="h-32 w-full object-cover" />
                <div className="absolute inset-0 flex items-center justify-center bg-background/40">
                  <Loader2 className="h-5 w-5 animate-spin text-foreground" />
                </div>
              </div>
            ))}
          </div>
        )}

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed bg-card px-4 py-4 text-sm font-medium text-muted-foreground transition hover:bg-secondary/40">
          {isUploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Mengupload {uploadingCount} gambar...
            </>
          ) : (
            <>
              <ImagePlus className="h-4 w-4" />
              {imageUrls.length > 0 ? "Tambah foto produk" : "Upload foto produk"}
            </>
          )}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={isUploading}
            className="hidden"
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>
    </Field>
  );
}
