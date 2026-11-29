import { ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Field } from "@/components/app-shell";
import { resolveApiAssetUrl } from "@/lib/api";

export type ProductImageItem =
  | { kind: "uploaded"; url: string }
  | { kind: "draft"; id: string; file: File; previewUrl: string };

interface ProductImageUploaderProps {
  productName: string;
  images: ProductImageItem[];
  onChange: (nextImages: ProductImageItem[]) => void;
  isUploading?: boolean;
  disabled?: boolean;
}

export function ProductImageUploader({
  productName,
  images,
  onChange,
  isUploading = false,
  disabled = false,
}: ProductImageUploaderProps) {
  const previewUrlsRef = useRef<Set<string>>(new Set());

  // Cleanup memory object URLs hanya saat komponen di-unmount
  useEffect(() => {
    const trackedUrls = previewUrlsRef.current;
    return () => {
      for (const url of trackedUrls) {
        URL.revokeObjectURL(url);
      }
      trackedUrls.clear();
    };
  }, []);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const draftItems: ProductImageItem[] = Array.from(files).map((file) => {
      const objectUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(objectUrl);
      return {
        kind: "draft",
        id: crypto.randomUUID(),
        file,
        previewUrl: objectUrl,
      };
    });

    onChange([...images, ...draftItems]);
  };

  const setPrimaryImage = (targetIndex: number) => {
    if (targetIndex <= 0 || disabled || isUploading) return;
    const nextImages = [...images];
    const [selectedItem] = nextImages.splice(targetIndex, 1);
    if (selectedItem) nextImages.unshift(selectedItem);
    onChange(nextImages);
    toast.success("Foto utama diubah");
  };

  const removeImage = (targetIndex: number) => {
    if (disabled || isUploading) return;
    const targetItem = images[targetIndex];
    if (targetItem?.kind === "draft") {
      URL.revokeObjectURL(targetItem.previewUrl);
      previewUrlsRef.current.delete(targetItem.previewUrl);
    }
    onChange(images.filter((_, idx) => idx !== targetIndex));
  };

  return (
    <Field
      label="Foto produk"
      hint="Bisa pilih beberapa gambar sekaligus (JPG, PNG, WebP, GIF maks 5 MB/file). Gambar akan diupload saat produk disimpan."
    >
      <div className="space-y-3">
        {images.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((item, idx) => {
              const resolvedSrc =
                item.kind === "uploaded"
                  ? (resolveApiAssetUrl(item.url) ?? item.url)
                  : item.previewUrl;
              const itemKey = item.kind === "uploaded" ? `${item.url}-${idx}` : item.id;
              const isPrimary = idx === 0;

              return (
                <div
                  key={itemKey}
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
                      disabled={disabled || isUploading}
                      onClick={() => setPrimaryImage(idx)}
                      className="absolute bottom-1.5 left-1.5 right-1.5 inline-flex items-center justify-center gap-1 rounded-xl bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground shadow-sm backdrop-blur transition hover:bg-background disabled:opacity-50"
                    >
                      <Star className="h-3 w-3" /> Jadikan utama
                    </button>
                  )}

                  {item.kind === "draft" && (
                    <span
                      className={`absolute left-2 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-medium text-muted-foreground shadow-sm backdrop-blur ${
                        isPrimary ? "bottom-1.5" : "top-2"
                      }`}
                    >
                      Draft
                    </span>
                  )}

                  <button
                    type="button"
                    title="Hapus foto"
                    disabled={disabled || isUploading}
                    onClick={() => removeImage(idx)}
                    className="absolute right-1.5 top-1.5 inline-flex items-center justify-center rounded-full bg-background/90 p-1.5 text-destructive shadow-sm backdrop-blur disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>

                  {isUploading && item.kind === "draft" && (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/40">
                      <Loader2 className="h-5 w-5 animate-spin text-foreground" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <label
          className={`flex items-center justify-center gap-2 rounded-xl border border-dashed bg-card px-4 py-4 text-sm font-medium text-muted-foreground transition ${
            disabled || isUploading
              ? "cursor-not-allowed opacity-60"
              : "cursor-pointer hover:bg-secondary/40"
          }`}
        >
          {isUploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Mengupload gambar...
            </>
          ) : (
            <>
              <ImagePlus className="h-4 w-4" />
              {images.length > 0 ? "Tambah foto produk" : "Pilih foto produk"}
            </>
          )}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={disabled || isUploading}
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>
    </Field>
  );
}