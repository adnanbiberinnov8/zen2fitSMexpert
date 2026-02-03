import type { Express } from "express";
import { authStorage } from "./storage";
import { isAuthenticated } from "./replitAuth";
import { sendEmail } from "../../services/sendgrid";

export function registerAuthRoutes(app: Express): void {
  // Login - Step 1: Verify credentials, optionally send 2FA code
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

      // Check if user has 2FA enabled
      if (user.twoFactorEnabled) {
        // Generate 2FA code
        const code = await authStorage.generate2FACode(user.id);

        // Send code via email
        const emailSent = await sendEmail({
          to: user.email,
          subject: "CDP Login Verification Code",
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #1E3A5F;">Login Verification</h2>
              <p>Hello ${user.displayName},</p>
              <p>Your verification code is:</p>
              <div style="background-color: #f4f4f4; padding: 20px; text-align: center; margin: 20px 0;">
                <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1E3A5F;">${code}</span>
              </div>
              <p>This code will expire in 10 minutes.</p>
              <p>If you didn't request this code, please ignore this email.</p>
              <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
              <p style="color: #666; font-size: 12px;">Customer Data Platform</p>
            </div>
          `,
          text: `Your CDP login verification code is: ${code}. This code will expire in 10 minutes.`,
        });

        if (!emailSent) {
          console.error("Failed to send 2FA email to:", user.email);
        }

        // Return that 2FA is required (don't create session yet)
        return res.json({
          success: true,
          requires2FA: true,
          userId: user.id,
          email: user.email,
          message: "Verification code sent to your email"
        });
      }

      // No 2FA - create session directly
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

  // Login - Step 2: Verify 2FA code and create session
  app.post("/api/auth/verify-2fa", async (req, res) => {
    try {
      const { userId, code } = req.body;

      if (!userId || !code) {
        return res.status(400).json({ success: false, error: "User ID and verification code required" });
      }

      // Verify the 2FA code
      const isValid = await authStorage.verify2FACode(userId, code);

      if (!isValid) {
        return res.status(401).json({ success: false, error: "Invalid or expired verification code" });
      }

      // Get user details
      const user = await authStorage.getUser(userId);

      if (!user) {
        return res.status(401).json({ success: false, error: "User not found" });
      }

      // Create session
      req.session.userId = user.id;
      req.session.userEmail = user.email;
      req.session.userRole = user.role || "admin";

      await authStorage.updateLastLogin(user.id);

      res.json({ success: true, user });
    } catch (error) {
      console.error("2FA verification error:", error);
      res.status(500).json({ success: false, error: "Verification failed" });
    }
  });

  // Resend 2FA code
  app.post("/api/auth/resend-2fa", async (req, res) => {
    try {
      const { userId } = req.body;

      if (!userId) {
        return res.status(400).json({ success: false, error: "User ID required" });
      }

      // Get user to verify they exist and get email
      const user = await authStorage.getUser(userId);

      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }

      // Generate new 2FA code
      const code = await authStorage.generate2FACode(userId);

      // Send code via email
      await sendEmail({
        to: user.email,
        subject: "CDP Login Verification Code",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #1E3A5F;">Login Verification</h2>
            <p>Hello ${user.displayName},</p>
            <p>Your new verification code is:</p>
            <div style="background-color: #f4f4f4; padding: 20px; text-align: center; margin: 20px 0;">
              <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1E3A5F;">${code}</span>
            </div>
            <p>This code will expire in 10 minutes.</p>
            <p>If you didn't request this code, please ignore this email.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="color: #666; font-size: 12px;">Customer Data Platform</p>
          </div>
        `,
        text: `Your new CDP login verification code is: ${code}. This code will expire in 10 minutes.`,
      });

      res.json({
        success: true,
        message: "New verification code sent to your email"
      });
    } catch (error) {
      console.error("Resend 2FA error:", error);
      res.status(500).json({ success: false, error: "Failed to resend code" });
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
      const { email, displayName, role, isActive, twoFactorEnabled } = req.body;

      const user = await authStorage.updateUser(id, { email, displayName, role, isActive, twoFactorEnabled });
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true, user });
    } catch (error) {
      console.error("Update user error:", error);
      res.status(500).json({ success: false, error: "Failed to update user" });
    }
  });

  // Toggle 2FA for a user
  app.patch("/api/admin-users/:id/2fa", isAuthenticated, async (req, res) => {
    try {
      const { id } = req.params;
      const { enabled } = req.body;

      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ success: false, error: "enabled must be a boolean" });
      }

      const user = await authStorage.updateUser(id, { twoFactorEnabled: enabled });
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }

      // If disabling 2FA, clean up any pending codes
      if (!enabled) {
        await authStorage.cleanup2FACodes(id);
      }

      res.json({
        success: true,
        user,
        message: `Two-factor authentication ${enabled ? 'enabled' : 'disabled'}`
      });
    } catch (error) {
      console.error("Toggle 2FA error:", error);
      res.status(500).json({ success: false, error: "Failed to update 2FA setting" });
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
