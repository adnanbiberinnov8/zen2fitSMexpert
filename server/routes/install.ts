import { Router } from "express";
import { pool, db } from "../db";
import { exec } from "child_process";
import { promisify } from "util";
import { adminUsers } from "../../shared/models/auth";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";

const execAsync = promisify(exec);
const router = Router();

router.post("/api/install", async (_req, res) => {
  try {
    // Check if tables already exist by querying for the users table
    const checkResult = await (pool as any).query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'users'
      ) as exists
    `);

    const tablesExist = checkResult.rows[0]?.exists === true;
    let tablesCreated = false;
    let pushOutput = "";

    if (!tablesExist) {
      // Run drizzle-kit push to create all tables
      console.log("🚀 Running database installation (drizzle-kit push)...");
      const { stdout, stderr } = await execAsync("npx drizzle-kit push", {
        env: { ...process.env },
        cwd: process.cwd(),
      });

      if (stdout) console.log("📦 drizzle-kit push output:", stdout);
      if (stderr) console.log("📦 drizzle-kit push stderr:", stderr);

      console.log("✅ Database tables created.");
      tablesCreated = true;
      pushOutput = stdout;
    }

    // Seed default admin user (always runs)
    let adminSeeded = false;
    try {
      const ADMIN_EMAIL = "bruno@innovate.si";
      const [existing] = await (db as any)
        .select()
        .from(adminUsers)
        .where(eq(adminUsers.email, ADMIN_EMAIL));

      if (!existing) {
        const passwordHash = await bcrypt.hash("bruno123", 10);
        await (db as any).insert(adminUsers).values({
          email: ADMIN_EMAIL,
          displayName: "Bruno",
          passwordHash,
          role: "admin",
        });
        console.log("👤 Admin user created.");
        adminSeeded = true;
      } else {
        console.log("👤 Admin user already exists, skipping.");
      }
    } catch (seedErr: any) {
      console.error("⚠️ Admin seed failed:", seedErr.message);
    }

    console.log("✅ Installation complete.");

    return res.json({
      status: "ok",
      message: tablesCreated
        ? "Database tables created and admin seeded."
        : "Database already installed. Admin seed checked.",
      tablesCreated,
      adminSeeded,
      ...(pushOutput ? { output: pushOutput } : {}),
    });
  } catch (error: any) {
    console.error("❌ Installation failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Installation failed: " + error.message,
    });
  }
});

// GET version for easy browser/status check
router.get("/api/install", async (_req, res) => {
  try {
    const checkResult = await (pool as any).query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'users'
      ) as exists
    `);

    const tablesExist = checkResult.rows[0]?.exists === true;

    return res.json({
      status: "ok",
      installed: tablesExist,
      message: tablesExist
        ? "Database is already installed."
        : "Database not installed. POST to /api/install to run installation.",
    });
  } catch (error: any) {
    return res.status(500).json({
      status: "error",
      message: "Failed to check installation: " + error.message,
    });
  }
});

export default router;
