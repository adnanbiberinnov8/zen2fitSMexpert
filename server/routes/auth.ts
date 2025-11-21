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
    const { username, password } = loginSchema.parse(req.body);

    const user = await PlatformUserModel.findOne({ username });
    if (!user) {
      return res.status(401).json({ success: false, error: "Invalid credentials" });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ success: false, error: "Invalid credentials" });
    }

    // Update last login
    user.lastLogin = new Date();
    await user.save();

    // Store user info in session
    (req.session as any).userId = user._id;
    (req.session as any).username = user.username;
    (req.session as any).role = user.role;

    // Log the login activity
    await activityLogger.logLogin(user.username, user._id);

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
    console.error("Login error:", error);
    res.status(400).json({ success: false, error: error.message || "Login failed" });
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

export default router;
