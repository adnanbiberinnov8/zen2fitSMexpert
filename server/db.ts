import { Pool as NeonPool, neonConfig } from '@neondatabase/serverless';
import pg from 'pg';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import ws from "ws";
import * as schema from "../shared/schema";

const { Pool: PgPool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Use standard pg driver for local PostgreSQL and Railway internal PostgreSQL
// Use Neon serverless driver only for Neon cloud PostgreSQL
const useStandardDriver = process.env.DATABASE_URL.includes('localhost') ||
                          process.env.DATABASE_URL.includes('127.0.0.1') ||
                          process.env.DATABASE_URL.includes('railway.internal') ||
                          process.env.DATABASE_URL.includes('shuttle.proxy.rlwy.net');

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
