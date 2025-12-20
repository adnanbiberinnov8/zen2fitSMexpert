import type { Express } from "express";
import { authStorage } from "./storage";
import { isAuthenticated } from "./replitAuth";

export function registerAuthRoutes(app: Express): void {
  // Login
  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body;
      
      if (!email || !password) {
        return res.status(400).json({ success: false, error: "Email and password required" });
      }

      const user = await authStorage.verifyPassword(email, password);
      
      if (!user) {
        return res.status(401).json({ success: false, error: "Invalid credentials" });
      }

      req.session.userId = user.id;
      req.session.userEmail = user.email;
      req.session.userRole = user.role || "admin";
      
      await authStorage.updateLastLogin(user.id);

      const { passwordHash, ...publicUser } = user;
      res.json({ success: true, user: publicUser });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ success: false, error: "Login failed" });
    }
  });

  // Logout
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ success: false, error: "Logout failed" });
      }
      res.clearCookie("connect.sid");
      res.json({ success: true });
    });
  });

  // Get current user
  app.get("/api/auth/user", async (req, res) => {
    if (!req.session?.userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    try {
      const user = await authStorage.getUser(req.session.userId);
      if (!user) {
        req.session.destroy(() => {});
        return res.status(401).json({ message: "Unauthorized" });
      }
      res.json(user);
    } catch (error) {
      console.error("Get user error:", error);
      res.status(500).json({ error: "Failed to get user" });
    }
  });

  // Admin user management routes (protected)
  app.get("/api/admin-users", isAuthenticated, async (req, res) => {
    try {
      const users = await authStorage.getAllUsers();
      res.json({ success: true, users });
    } catch (error) {
      console.error("Get users error:", error);
      res.status(500).json({ success: false, error: "Failed to get users" });
    }
  });

  app.post("/api/admin-users", isAuthenticated, async (req, res) => {
    try {
      const { email, displayName, password, role } = req.body;
      
      if (!email || !displayName || !password) {
        return res.status(400).json({ success: false, error: "Email, display name, and password required" });
      }

      if (password.length < 8) {
        return res.status(400).json({ success: false, error: "Password must be at least 8 characters" });
      }

      const existingUser = await authStorage.getUserByEmail(email);
      if (existingUser) {
        return res.status(400).json({ success: false, error: "Email already in use" });
      }

      const user = await authStorage.createUser(email, displayName, password, role || "admin");
      res.json({ success: true, user });
    } catch (error) {
      console.error("Create user error:", error);
      res.status(500).json({ success: false, error: "Failed to create user" });
    }
  });

  app.patch("/api/admin-users/:id", isAuthenticated, async (req, res) => {
    try {
      const { id } = req.params;
      const { email, displayName, role, isActive } = req.body;
      
      const user = await authStorage.updateUser(id, { email, displayName, role, isActive });
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true, user });
    } catch (error) {
      console.error("Update user error:", error);
      res.status(500).json({ success: false, error: "Failed to update user" });
    }
  });

  app.patch("/api/admin-users/:id/password", isAuthenticated, async (req, res) => {
    try {
      const { id } = req.params;
      const { password } = req.body;
      
      if (!password || password.length < 8) {
        return res.status(400).json({ success: false, error: "Password must be at least 8 characters" });
      }

      const success = await authStorage.updatePassword(id, password);
      if (!success) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Update password error:", error);
      res.status(500).json({ success: false, error: "Failed to update password" });
    }
  });

  app.delete("/api/admin-users/:id", isAuthenticated, async (req, res) => {
    try {
      const { id } = req.params;
      
      if (id === req.session.userId) {
        return res.status(400).json({ success: false, error: "Cannot delete your own account" });
      }

      const success = await authStorage.deleteUser(id);
      if (!success) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Delete user error:", error);
      res.status(500).json({ success: false, error: "Failed to delete user" });
    }
  });
}
