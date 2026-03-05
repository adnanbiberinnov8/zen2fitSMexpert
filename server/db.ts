import { Pool as NeonPool, neonConfig } from '@neondatabase/serverless';
import pg from 'pg';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import ws from "ws";
import * as schema from "../shared/pg-schema";

console.log('🔧 Initializing database connection...');

const { Pool: PgPool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

console.log('🔍 DATABASE_URL:', process.env.DATABASE_URL?.substring(0, 50) + '...');
console.log('🔍 RAILWAY_ENVIRONMENT:', process.env.RAILWAY_ENVIRONMENT);

// Use standard pg driver for local PostgreSQL and Railway PostgreSQL
// Use Neon serverless driver only for Neon cloud PostgreSQL (neon.tech)
const isRailway = process.env.RAILWAY_ENVIRONMENT !== undefined;
const isLocalDatabase = process.env.DATABASE_URL.includes('localhost') ||
                        process.env.DATABASE_URL.includes('127.0.0.1');
const isNeonDatabase = process.env.DATABASE_URL.includes('neon.tech');

const useStandardDriver = isLocalDatabase || (isRailway && !isNeonDatabase);

let pool: NeonPool | pg.Pool;
let db: ReturnType<typeof drizzleNeon> | ReturnType<typeof drizzlePg>;

if (useStandardDriver) {
  // Use standard pg driver for local and Railway PostgreSQL
  pool = new PgPool({ connectionString: process.env.DATABASE_URL });
  db = drizzlePg({ client: pool as pg.Pool, schema });
  console.log('📦 Using standard PostgreSQL driver (pg)');
} else {
  // Use Neon serverless driver for Neon cloud PostgreSQL
  neonConfig.webSocketConstructor = ws;
  pool = new NeonPool({ connectionString: process.env.DATABASE_URL });
  db = drizzleNeon({ client: pool as NeonPool, schema });
  console.log('☁️ Using Neon serverless PostgreSQL driver');
}

export { pool, db };
