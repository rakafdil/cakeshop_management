import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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
  });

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
  console.log('Uploading product image to S3:', { bucket: bucket_name, key, size: body.length, type: file.type });
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket_name,
      Key: key,
      Body: body,
      ContentType: file.type,
    }),
  );

  const publicBase = env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  const url = publicBase ? `${publicBase}/${key}` : `/api/products/images/${key}`;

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
