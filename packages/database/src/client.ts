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

const isNeonHost = /(?:\.|-)neon\.tech$/i.test(new URL(url).hostname);

export const queryClient = postgres(url, {
  ssl: isNeonHost ? 'require' : undefined,
});

export const db = drizzle(queryClient, { schema });
