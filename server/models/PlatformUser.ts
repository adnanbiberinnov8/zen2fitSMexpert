import mongoose from "mongoose";
import type { PlatformUser } from "@shared/schema";

const PlatformUserSchema = new mongoose.Schema<PlatformUser>({
  _id: { type: String, required: true },
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true }, // Hashed with bcrypt
  email: { type: String },
  role: { type: String, enum: ["admin", "user"], default: "user" },
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date }
}, { _id: false });

// Note: unique: true in the schema already creates the index, no need to duplicate it

export const PlatformUserModel = mongoose.model<PlatformUser>("PlatformUser", PlatformUserSchema);
