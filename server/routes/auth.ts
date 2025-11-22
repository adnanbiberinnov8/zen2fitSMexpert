import { Router } from "express";
import bcrypt from "bcrypt";
import { nanoid } from "nanoid";
import { PlatformUserModel } from "../models/PlatformUser";
import { activityLogger } from "../services/activity-logger";
import { z } from "zod";

const router = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const createUserSchema = z.object({
  username: z.string().min(3),
  password: z.string().min(6),
  email: z.string().email().optional(),
  role: z.enum(["admin", "user"]).default("user"),
});

// Login endpoint
router.post("/login", async (req, res) => {
  try {
    console.log(`🔐 Login attempt for username: ${req.body.username}`);
    
    const { username, password } = loginSchema.parse(req.body);

    const user = await PlatformUserModel.findOne({ username });
    if (!user) {
      console.warn(`❌ Login failed: User '${username}' not found in database`);
      return res.status(401).json({ success: false, error: "Invalid credentials" });
    }

    console.log(`✓ User '${username}' found in database (ID: ${user._id})`);

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      console.warn(`❌ Login failed: Invalid password for user '${username}'`);
      return res.status(401).json({ success: false, error: "Invalid credentials" });
    }

    console.log(`✓ Password valid for user '${username}'`);

    // Update last login
    try {
      user.lastLogin = new Date();
      await user.save();
      console.log(`✓ Updated lastLogin for user '${username}'`);
    } catch (saveError: any) {
      console.error(`⚠️  Failed to update lastLogin:`, saveError.message);
      // Continue anyway - this is not critical
    }

    // Store user info in session
    try {
      (req.session as any).userId = user._id;
      (req.session as any).username = user.username;
      (req.session as any).role = user.role;
      
      // Save session explicitly and wait for it
      await new Promise<void>((resolve, reject) => {
        req.session.save((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      
      console.log(`✓ Session created and saved for user '${username}'`);
    } catch (sessionError: any) {
      console.error(`❌ CRITICAL: Failed to save session:`, sessionError);
      throw new Error(`Session save failed: ${sessionError.message}`);
    }

    // Log the login activity (non-critical, already has error handling)
    await activityLogger.logLogin(user.username, user._id);

    console.log(`✅ Login successful for user '${username}'`);

    res.json({
      success: true,
      data: {
        userId: user._id,
        username: user.username,
        role: user.role,
        email: user.email,
      }
    });
  } catch (error: any) {
    console.error("❌ Login error:", error);
    console.error("   Stack:", error.stack);
    res.status(500).json({ success: false, error: error.message || "Login failed" });
  }
});

// Logout endpoint
router.post("/logout", async (req, res) => {
  const session = req.session as any;
  const username = session?.username || "unknown";
  const userId = session?.userId;

  // Log the logout activity before destroying session
  await activityLogger.logLogout(username, userId);

  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ success: false, error: "Logout failed" });
    }
    res.json({ success: true });
  });
});

// Check authentication status
router.get("/check", (req, res) => {
  const session = req.session as any;
  if (session && session.userId) {
    res.json({
      success: true,
      data: {
        userId: session.userId,
        username: session.username,
        role: session.role,
      }
    });
  } else {
    res.status(401).json({ success: false, error: "Not authenticated" });
  }
});

// Create new user (admin only)
router.post("/users", async (req, res) => {
  try {
    const session = req.session as any;
    if (!session || !session.userId || session.role !== "admin") {
      return res.status(403).json({ success: false, error: "Admin access required" });
    }

    const userData = createUserSchema.parse(req.body);

    // Check if username already exists
    const existingUser = await PlatformUserModel.findOne({ username: userData.username });
    if (existingUser) {
      return res.status(400).json({ success: false, error: "Username already exists" });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(userData.password, 10);

    // Create new user
    const newUser = new PlatformUserModel({
      _id: nanoid(),
      username: userData.username,
      password: hashedPassword,
      email: userData.email,
      role: userData.role,
      createdAt: new Date(),
    });

    await newUser.save();

    // Log the user creation activity
    await activityLogger.logUserCreated(session.username, newUser.username, newUser.role, session.userId);

    res.json({
      success: true,
      data: {
        userId: newUser._id,
        username: newUser.username,
        role: newUser.role,
        email: newUser.email,
      }
    });
  } catch (error: any) {
    console.error("Create user error:", error);
    res.status(400).json({ success: false, error: error.message || "Failed to create user" });
  }
});

// Get all users (admin only)
router.get("/users", async (req, res) => {
  try {
    const session = req.session as any;
    if (!session || !session.userId || session.role !== "admin") {
      return res.status(403).json({ success: false, error: "Admin access required" });
    }

    const users = await PlatformUserModel.find({}, { password: 0 }).sort({ createdAt: -1 });

    res.json({ success: true, data: users });
  } catch (error: any) {
    console.error("Get users error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch users" });
  }
});

// Production diagnostic endpoint (no auth required for troubleshooting)
router.get("/diagnostic", async (req, res) => {
  try {
    const mongoose = await import('mongoose');
    
    const diagnostic = {
      environment: process.env.NODE_ENV || 'development',
      mongodbConnected: mongoose.default.connection.readyState === 1,
      platformUsers: {
        total: 0,
        admin: false,
        bruno: false,
      },
      sessionStore: {
        configured: true,
        mongoUrl: process.env.MONGODB_URI ? 'Set (MONGODB_URI)' : process.env.DATABASE_URL ? 'Set (DATABASE_URL)' : 'Not set',
      },
      cookie: {
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
      },
    };

    // Check if platform users exist
    if (mongoose.default.connection.readyState === 1) {
      const adminUser = await PlatformUserModel.findOne({ username: 'admin' });
      const brunoUser = await PlatformUserModel.findOne({ username: 'bruno' });
      const totalUsers = await PlatformUserModel.countDocuments();
      
      diagnostic.platformUsers.total = totalUsers;
      diagnostic.platformUsers.admin = !!adminUser;
      diagnostic.platformUsers.bruno = !!brunoUser;
    }

    res.json({ success: true, data: diagnostic });
  } catch (error: any) {
    console.error("Diagnostic error:", error);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
    });
  }
});

// Manual platform user seeding endpoint (no auth required for initial setup)
router.post("/seed-platform-users", async (req, res) => {
  try {
    console.log('🌱 Manual platform user seeding triggered');
    
    const results = {
      created: [] as string[],
      existing: [] as string[],
      errors: [] as string[],
    };

    const adminUsers = [
      { username: "admin", password: "supersecrettt", email: "admin@example.com", role: "admin" as const },
      { username: "bruno", password: "bruno123", email: "bruno@example.com", role: "admin" as const },
    ];

    for (const userData of adminUsers) {
      try {
        const existingUser = await PlatformUserModel.findOne({ username: userData.username });
        if (existingUser) {
          console.log(`✓ User ${userData.username} already exists`);
          results.existing.push(userData.username);
          continue;
        }

        const hashedPassword = await bcrypt.hash(userData.password, 10);
        const user = new PlatformUserModel({
          _id: nanoid(),
          username: userData.username,
          password: hashedPassword,
          email: userData.email,
          role: userData.role,
          createdAt: new Date(),
        });

        await user.save();
        console.log(`✓ Created user: ${userData.username}`);
        results.created.push(userData.username);
      } catch (userError: any) {
        console.error(`❌ Error creating user ${userData.username}:`, userError);
        results.errors.push(`${userData.username}: ${userError.message}`);
      }
    }

    console.log('✅ Manual platform user seeding completed');

    res.json({
      success: true,
      data: {
        message: "Platform user seeding completed",
        created: results.created,
        existing: results.existing,
        errors: results.errors,
      }
    });
  } catch (error: any) {
    console.error("❌ Manual seed error:", error);
    res.status(500).json({ 
      success: false, 
      error: error.message,
    });
  }
});

export default router;
