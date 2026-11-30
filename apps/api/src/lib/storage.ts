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

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await put();
      lastErr = undefined;
      break;
    } catch (err) {
      lastErr = err;
      // Reset singleton client on failure; transient 403/signature/client-state issues can recover.
      s3Client = null;
      if (attempt === 0) continue;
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
      bodyText: bodyText?.slice(0, 500),
    });
    throw new ApiError(
      502,
      'INTERNAL_ERROR',
      `Gagal mengunggah gambar ke storage${meta?.httpStatusCode ? ` (HTTP ${meta.httpStatusCode})` : ''}. ${detail}${bodyText ? ` | response: ${bodyText.slice(0, 200)}` : ''}`,
    );
  }

  const publicBase = env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  // Neon/S3 public URL format: <publicBase>/<bucket>/<key>
  const bucketPrefix = bucket_name ? `/${bucket_name}` : '';
  const baseHasBucket = bucketPrefix && publicBase?.endsWith(bucketPrefix);
  const url = publicBase
    ? `${publicBase}${baseHasBucket ? '' : bucketPrefix}/${key}`
    : `/api/products/images/${key}`;

  return { key, url };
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
        Bucket: env.S3_BUCKET_NAME,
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
    throw notFound('Gambar tidak ditemukan');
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
