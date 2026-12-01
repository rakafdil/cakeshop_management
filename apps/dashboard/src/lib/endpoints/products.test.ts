import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveBucketImageUrl } from "./products";

describe("resolveBucketImageUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the URL returned by the API instead of rebuilding it from dashboard config", () => {
    vi.stubEnv("VITE_STORAGE_PUBLIC_URL", "https://different.example.com");
    const uploaded = {
      key: "products/cake.webp",
      url: "https://images.example.com/catalog/products/cake.webp",
    };

    expect(resolveBucketImageUrl(uploaded)).toBe(uploaded.url);
  });
});
