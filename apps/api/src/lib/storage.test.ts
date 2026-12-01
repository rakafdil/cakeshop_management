import { describe, expect, test } from "bun:test";
import { buildProductImageUrl } from "./storage";

describe("buildProductImageUrl", () => {
	test("appends the object key to the configured public bucket URL", () => {
		expect(
			buildProductImageUrl(
				"products/cake.webp",
				"https://images.example.com",
				"catalog",
			),
		).toBe("https://images.example.com/catalog/products/cake.webp");
	});

	test("does not duplicate the bucket when the public URL already includes it", () => {
		expect(
			buildProductImageUrl(
				"products/cake.webp",
				"https://images.example.com/catalog/",
				"catalog",
			),
		).toBe("https://images.example.com/catalog/products/cake.webp");
	});

	test("falls back to the API image route when no public URL is configured", () => {
		expect(buildProductImageUrl("/products/cake.webp")).toBe(
			"/api/products/images/products/cake.webp",
		);
	});
});
