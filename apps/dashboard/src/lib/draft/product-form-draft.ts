import type { ProductImageItem } from "@/components/product/ProductImageUploader";

const DB_NAME = "cakeshop-drafts";
const STORE_NAME = "product-form-images";
const DB_VERSION = 1;

type PersistedImageEntry =
  | { kind: "uploaded"; url: string }
  | {
      kind: "draft";
      id: string;
      name: string;
      type: string;
      lastModified: number;
      blob: Blob;
    };

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Gagal membuka IndexedDB"));
  });
}

async function putImagesToIdb(key: string, entries: PersistedImageEntry[]): Promise<void> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    if (entries.length === 0) {
      store.delete(key);
    } else {
      store.put(entries, key);
    }

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Gagal menyimpan draft gambar"));
    };
  });
}

async function getImagesFromIdb(key: string): Promise<PersistedImageEntry[]> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(key);

    request.onsuccess = () => {
      db.close();
      const result = request.result;
      resolve(Array.isArray(result) ? (result as PersistedImageEntry[]) : []);
    };
    request.onerror = () => {
      db.close();
      reject(request.error ?? new Error("Gagal membaca draft gambar"));
    };
  });
}

async function deleteImagesFromIdb(key: string): Promise<void> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(key);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Gagal menghapus draft gambar"));
    };
  });
}

export async function saveProductFormDraft<TForm>(
  key: string,
  form: TForm,
  images: ProductImageItem[],
): Promise<void> {
  try {
    window.localStorage.setItem(key, JSON.stringify(form));
  } catch {
    // Abaikan jika localStorage diblokir
  }

  const persistedEntries: PersistedImageEntry[] = images.map((item) => {
    if (item.kind === "uploaded") {
      return { kind: "uploaded", url: item.url };
    }
    return {
      kind: "draft",
      id: item.id,
      name: item.file.name,
      type: item.file.type,
      lastModified: item.file.lastModified,
      blob: item.file.slice(0, item.file.size, item.file.type),
    };
  });

  try {
    await putImagesToIdb(key, persistedEntries);
  } catch {
    // Abaikan jika IndexedDB tidak tersedia
  }
}

export async function loadProductFormDraft<TForm>(key: string): Promise<{
  form: Partial<TForm> | null;
  images: ProductImageItem[];
  hasDraft: boolean;
}> {
  let parsedForm: Partial<TForm> | null = null;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      parsedForm = JSON.parse(raw) as Partial<TForm>;
    }
  } catch {
    window.localStorage.removeItem(key);
  }

  let restoredImages: ProductImageItem[] = [];
  try {
    const entries = await getImagesFromIdb(key);
    restoredImages = entries.map((entry) => {
      if (entry.kind === "uploaded") {
        return { kind: "uploaded", url: entry.url };
      }
      const reconstructedFile = new File([entry.blob], entry.name, {
        type: entry.type,
        lastModified: entry.lastModified,
      });
      return {
        kind: "draft",
        id: entry.id,
        file: reconstructedFile,
        previewUrl: URL.createObjectURL(reconstructedFile),
      };
    });
  } catch {
    restoredImages = [];
  }

  return {
    form: parsedForm,
    images: restoredImages,
    hasDraft: Boolean(parsedForm) || restoredImages.length > 0,
  };
}

export async function clearProductFormDraft(key: string): Promise<void> {
  window.localStorage.removeItem(key);
  try {
    await deleteImagesFromIdb(key);
  } catch {
    // Abaikan error pembersihan IndexedDB
  }
}