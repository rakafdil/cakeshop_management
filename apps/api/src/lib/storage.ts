import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env';
import { ApiError, badRequest, notFound } from './errors';

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

let s3Client: S3Client | null = null;

const bucket_name = env.S3_BUCKET_NAME?.trim();

function getS3Client(): S3Client {
  if (s3Client) return s3Client;

  if (
    !env.AWS_REGION ||
    !env.AWS_ENDPOINT_URL_S3 ||
    !env.AWS_ACCESS_KEY_ID ||
    !env.AWS_SECRET_ACCESS_KEY
  ) {
    throw new ApiError(
      500,
      'INTERNAL_ERROR',
      'Konfigurasi object storage (AWS_*) belum lengkap di environment API',
    );
  }

  s3Client = new S3Client({
    region: env.AWS_REGION,
    endpoint: env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
    // S3-compatible providers (Neon/Tigris/R2) can reject default flexible checksums.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  } as any);

  return s3Client;
}

function getStorageResponseHeaders(error: unknown): Record<string, string> {
  const headers = (error as any)?.$response?.headers;
  const names = ['server', 'cf-ray', 'via', 'x-amz-request-id', 'x-amz-id-2', 'x-request-id'];
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = typeof headers?.get === 'function' ? headers.get(name) : headers?.[name];
      return typeof value === 'string' ? [[name, value]] : [];
    }),
  );
}

export async function uploadProductImage(file: File): Promise<{ key: string; url: string }> {
  const ext = ALLOWED_MIME_TYPES[file.type];
  if (!ext) {
    throw badRequest('Format gambar harus JPG, PNG, WebP, atau GIF');
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    throw badRequest('Ukuran gambar maksimal 5 MB');
  }

  const key = `products/${crypto.randomUUID()}.${ext}`;
  const body = new Uint8Array(await file.arrayBuffer());

  const put = () =>
    getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket_name,
        Key: key,
        Body: body,
        ContentType: file.type,
      }),
    );

  const maxAttempts = 5;
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await put();
      lastErr = undefined;
      break;
    } catch (err) {
      lastErr = err;
      s3Client = null;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }

  if (lastErr) {
    const err = lastErr;
    const anyErr = err as any;
    const rawDetail =
      err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown S3 error';
    // AWS SDK v3 in Workers can throw DOMParser deserialization noise; keep clean message for client.
    const detail = rawDetail.includes('DOMParser is not defined')
      ? 'Storage endpoint menolak request (respons error tidak bisa diparse di Worker runtime)'
      : rawDetail;
    const meta = anyErr?.$metadata;
    let bodyText: string | undefined;
    try {
      const body = anyErr?.$response?.body;
      if (typeof body === 'string') bodyText = body;
      else if (body && typeof body.transformToString === 'function') bodyText = await body.transformToString();
      else if (body && typeof body.text === 'function') bodyText = await body.text();
    } catch {
      // ignore
    }
    console.error('[storage] uploadProductImage failed:', {
      detail: rawDetail,
      name: anyErr?.name,
      code: anyErr?.Code ?? anyErr?.code,
      httpStatus: meta?.httpStatusCode,
      requestId: meta?.requestId,
      cfId: meta?.cfId,
      extendedRequestId: meta?.extendedRequestId,
      responseHeaders: getStorageResponseHeaders(err),
      bodyText: bodyText?.slice(0, 500),
    });
    throw new ApiError(
      502,
      'INTERNAL_ERROR',
      `Gagal mengunggah gambar ke storage${meta?.httpStatusCode ? ` (HTTP ${meta.httpStatusCode})` : ''}. ${detail}${bodyText ? ` | response: ${bodyText.slice(0, 200)}` : ''}`,
    );
  }

  return { key, url: buildProductImageUrl(key, env.S3_PUBLIC_BASE_URL, bucket_name) };
}

export function buildProductImageUrl(
  key: string,
  publicBaseUrl?: string,
  bucketName?: string,
): string {
  const publicBase = publicBaseUrl?.trim().replace(/\/+$/, '');
  const normalizedKey = key.replace(/^\/+/, '');
  if (!publicBase) return `/api/products/images/${normalizedKey}`;

  const bucketPrefix = bucketName ? `/${bucketName}` : '';
  const baseHasBucket = bucketPrefix && publicBase.endsWith(bucketPrefix);
  return `${publicBase}${baseHasBucket ? '' : bucketPrefix}/${normalizedKey}`;
}

export async function getProductImage(
  key: string,
): Promise<{ body: ReadableStream | Uint8Array; contentType: string }> {
  const normalized = key.replace(/^\/+/, '');
  if (!normalized.startsWith('products/') || normalized.includes('..')) {
    throw notFound('Gambar tidak ditemukan');
  }

  try {
    const res = await getS3Client().send(
      new GetObjectCommand({
        Bucket: bucket_name,
        Key: normalized,
      }),
    );

    if (!res.Body) {
      throw notFound('Gambar tidak ditemukan');
    }

    const bytes = await res.Body.transformToByteArray();
    return {
      body: bytes,
      contentType: res.ContentType ?? 'application/octet-stream',
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const anyErr = err as any;
    const meta = anyErr?.$metadata;
    const code = anyErr?.Code ?? anyErr?.code;
    if (meta?.httpStatusCode === 404 || code === 'NoSuchKey' || code === 'NotFound') {
      throw notFound('Gambar tidak ditemukan');
    }

    console.error('[storage] getProductImage failed:', {
      name: anyErr?.name,
      code,
      httpStatus: meta?.httpStatusCode,
      requestId: meta?.requestId,
      cfId: meta?.cfId,
      extendedRequestId: meta?.extendedRequestId,
      responseHeaders: getStorageResponseHeaders(err),
    });
    throw new ApiError(
      502,
      'INTERNAL_ERROR',
      `Gagal mengambil gambar dari storage${meta?.httpStatusCode ? ` (HTTP ${meta.httpStatusCode})` : ''}`,
    );
  }
}

export function extractProductImageKey(urlOrKey: string | null | undefined): string | null {
  if (!urlOrKey) return null;
  const raw = urlOrKey.trim();
  if (!raw) return null;
  // already a key
  if (raw.startsWith('products/')) return raw.replace(/^\/+/, '');

  try {
    // /api/products/images/products/<file>
    const path = raw.startsWith('http://') || raw.startsWith('https://')
      ? new URL(raw).pathname
      : raw;
    const decoded = decodeURIComponent(path);
    const idx = decoded.indexOf('products/');
    if (idx >= 0) {
      const key = decoded.slice(idx).replace(/^\/+/, '');
      if (!key.includes('..')) return key;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function deleteProductImagesByUrls(urls: Array<string | null | undefined>): Promise<void> {
  const keys = [...new Set(urls.map(extractProductImageKey).filter((k): k is string => !!k))];
  if (keys.length === 0) return;

  const client = getS3Client();
  for (const key of keys) {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: bucket_name, Key: key }));
    } catch (err) {
      console.error('[storage] deleteProductImage failed:', { key, err });
      // best-effort: jangan gagalkan operasi utama DB
    }
  }
}
