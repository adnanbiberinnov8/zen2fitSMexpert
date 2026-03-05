import "dotenv/config";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { adminUsers } from "../shared/models/auth";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";

const EMAIL = "bruno@innovate.si";
const PASSWORD = "bruno123";
const DISPLAY_NAME = "Bruno";

async function seed() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle({ client: pool });

  const [existing] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.email, EMAIL));

  if (existing) {
    console.log(`Admin user ${EMAIL} already exists, skipping.`);
  } else {
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    await db.insert(adminUsers).values({
      email: EMAIL,
      displayName: DISPLAY_NAME,
      passwordHash,
      role: "admin",
    });
    console.log(`Admin user ${EMAIL} created.`);
  }

  await pool.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
