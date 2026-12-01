import { readFileSync } from "node:fs";

const API = process.env.SMOKE_API_URL ?? "https://cakeshop-api.boo-yeah115.workers.dev";
const ORIGIN = process.env.SMOKE_ORIGIN ?? "https://cakeshop-dashboard.boo-yeah115.workers.dev";
const EMAIL = process.env.SMOKE_EMAIL;
const PASSWORD = process.env.SMOKE_PASSWORD;
const COOKIE = process.env.SMOKE_COOKIE; // optional: "ck_token=...; ck_csrf=..."

let cookie = COOKIE ?? "";
let csrf = COOKIE?.match(/ck_csrf=([^;]+)/)?.[1] ?? "";

function mergeCookies(res) {
  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set) {
    const kv = c.split(";")[0];
    const name = kv.split("=")[0];
    const parts = cookie.split(";").map(s => s.trim()).filter(Boolean).filter(p => !p.startsWith(name + "="));
    parts.push(kv);
    cookie = parts.join("; ");
    if (name === "ck_csrf") csrf = kv.split("=")[1];
  }
}

async function req(path, opts = {}) {
  const headers = { Accept: "application/json", Origin: ORIGIN, ...(opts.headers ?? {}) };
  if (cookie) headers.Cookie = cookie;
  if (csrf && !["GET","HEAD","OPTIONS"].includes((opts.method ?? "GET").toUpperCase())) headers["x-csrf-token"] = csrf;
  const res = await fetch(API + path, { ...opts, headers });
  mergeCookies(res);
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, ok: res.ok, body, headers: res.headers };
}

function log(name, r) {
  const ok = r.status >= 200 && r.status < 300;
  console.log(`${ok ? "PASS" : "FAIL"} ${r.status} ${name}`);
  if (!ok) console.log("  ", typeof r.body === "string" ? r.body.slice(0,200) : JSON.stringify(r.body).slice(0,200));
}

async function main() {
  const results = [];
  const step = async (name, fn) => { try { const r = await fn(); log(name, r); results.push({name, ...r}); return r; } catch(e){ console.log(`FAIL ERR ${name}`); console.log("  ", e.message); results.push({name,status:0,ok:false,body:e.message}); return {status:0,ok:false,body:e.message}; } };

  await step("GET /api/health", () => req("/api/health"));

  if (!COOKIE) {
    if (!EMAIL || !PASSWORD) throw new Error("Set SMOKE_EMAIL & SMOKE_PASSWORD, or SMOKE_COOKIE");
    await step("POST /api/auth/login", () => req("/api/auth/login", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({email:EMAIL,password:PASSWORD}) }));
  }
  await step("GET /api/auth/me", () => req("/api/auth/me"));

  for (const p of [
    "/api/product-categories?pageSize=100",
    "/api/uoms?pageSize=100",
    "/api/ingredients?pageSize=100",
    "/api/tools?pageSize=100",
    "/api/products?pageSize=100",
  ]) {
    await step(`GET ${p}`, () => req(p));
  }

  const png = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,10,73,68,65,84,120,156,99,248,15,0,0,1,1,0,5,0,209,143,79,0,0,0,0,73,69,78,68,174,66,96,130]);
  const fd = new FormData();
  fd.append("file", new Blob([png], {type:"image/png"}), "smoke.png");
  const up = await step("POST /api/products/upload-image", () => req("/api/products/upload-image", { method:"POST", body: fd }));
  const imageUrl = up.body?.data?.url;
  const imageKey = up.body?.data?.key;

  if (!up.ok || !imageUrl || !imageKey) {
    if (up.ok) {
      const invalidUpload = {
        name: "POST /api/products/upload-image response",
        status: 500,
        ok: false,
        body: "Upload response is missing the image URL or object key",
      };
      log(invalidUpload.name, invalidUpload);
      results.push(invalidUpload);
    }
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} passed`);
    process.exitCode = 1;
    return;
  }

  if (imageUrl && imageKey) {
    await step("GET uploaded image URL", async () => {
      const objectUrl = new URL(imageUrl, API);
      const response = await fetch(objectUrl);
      const image = await response.arrayBuffer();
      const matchesKey = objectUrl.pathname.endsWith(`/${imageKey}`);
      const matchesUpload = Buffer.from(image).equals(png);
      return {
        status: response.status,
        ok: response.ok && matchesKey && matchesUpload,
        body: response.ok && matchesKey && matchesUpload
          ? `Fetched ${image.byteLength} bytes identical to uploaded object`
          : "Fetched image differs from the uploaded bytes or key",
      };
    });
  }

  const canonicalImageUrl = imageUrl ? new URL(imageUrl, API).href : null;
  const created = await step("POST /api/products", () => req("/api/products", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({
    name: `Smoke Test ${Date.now()}`,
    description: "smoke test - safe to delete",
    isActive: true,
    productionType: "unit",
    fulfillmentType: "pre_order",
    marketSegment: "everyday_budget",
    basePrice: "0",
    imageUrl: canonicalImageUrl,
    imageUrls: canonicalImageUrl ? [canonicalImageUrl] : [],
  })}));
  const id = created.body?.data?.id;

  if (imageUrl && id) {
    const savedProduct = created.body?.data;
    const urlMatches =
      savedProduct?.imageUrl === canonicalImageUrl &&
      savedProduct?.imageUrls?.[0] === canonicalImageUrl;
    const verification = {
      name: "POST /api/products stores the uploaded image URL",
      status: urlMatches ? 200 : 500,
      ok: urlMatches,
      body: urlMatches
        ? "imageUrl and imageUrls match the uploaded object URL"
        : JSON.stringify({ expectedUrl: canonicalImageUrl, imageUrl: savedProduct?.imageUrl, imageUrls: savedProduct?.imageUrls }),
    };
    log(verification.name, verification);
    results.push(verification);

    await step("GET database imageUrl returns the uploaded object", async () => {
      const response = await fetch(savedProduct.imageUrl);
      const image = await response.arrayBuffer();
      const matchesUpload = Buffer.from(image).equals(png);
      return {
        status: response.status,
        ok: response.ok && matchesUpload,
        body: response.ok && matchesUpload
          ? `Fetched ${image.byteLength} bytes identical to uploaded object`
          : "Database imageUrl did not return the uploaded bytes",
      };
    });
  }

  if (id) {
    await step(`GET /api/products/${id}`, () => req(`/api/products/${id}`));
    await step(`DELETE /api/products/${id}`, () => req(`/api/products/${id}`, { method:"DELETE" }));
  }

  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
