import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index';

const url = process.env.API_DATABASE_URL;

if (!url) {
  throw new Error('API_DATABASE_URL is required');
}

if (!(url.startsWith('postgres://') || url.startsWith('postgresql://'))) {
  throw new Error('API_DATABASE_URL must be a PostgreSQL URL');
}

const hostname = new URL(url).hostname;
const isNeonHost = /(?:\.|-)neon\.tech$/i.test(hostname);
const isNeonPooler = /-pooler\./i.test(hostname);

export const queryClient = postgres(url, {
  ssl: isNeonHost ? 'require' : undefined,
  max: 1,
  idle_timeout: 10,
  max_lifetime: 60 * 5,
  connect_timeout: 10,
  fetch_types: false,
  // Neon transaction pooler (-pooler) tidak mendukung prepared statements dengan aman.
  prepare: isNeonPooler ? false : undefined,
});

export const db = drizzle(queryClient, { schema });
