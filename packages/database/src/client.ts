import 'dotenv/config';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema/index';

const url = process.env.API_DATABASE_URL;

if (!url) {
  throw new Error('API_DATABASE_URL is required');
}

if (!(url.startsWith('postgres://') || url.startsWith('postgresql://'))) {
  throw new Error('API_DATABASE_URL must be a PostgreSQL URL');
}

// CF Workers: gunakan fetch untuk query biasa (stabil), WebSocket hanya untuk transaksi interaktif.
neonConfig.poolQueryViaFetch = true;
if (typeof globalThis.WebSocket !== 'undefined') {
  neonConfig.webSocketConstructor = globalThis.WebSocket as any;
}

export const queryClient = new Pool({
  connectionString: url,
  max: 1,
});

export const db = drizzle(queryClient, { schema });
