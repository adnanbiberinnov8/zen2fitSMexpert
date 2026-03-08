import { Router } from "express";
import { pool } from "../db";
import { exec } from "child_process";
import { promisify } from "util";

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

    if (tablesExist) {
      return res.json({
        status: "ok",
        message: "Database already installed. No action needed.",
        installed: false,
      });
    }

    // Run drizzle-kit push to create all tables
    console.log("🚀 Running database installation (drizzle-kit push)...");
    const { stdout, stderr } = await execAsync("npx drizzle-kit push", {
      env: { ...process.env },
      cwd: process.cwd(),
    });

    if (stdout) console.log("📦 drizzle-kit push output:", stdout);
    if (stderr) console.log("📦 drizzle-kit push stderr:", stderr);

    console.log("✅ Database installation complete.");

    return res.json({
      status: "ok",
      message: "Database tables created successfully.",
      installed: true,
      output: stdout,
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
