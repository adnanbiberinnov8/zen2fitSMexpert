import { adminUsers, type AdminUser, type PublicAdminUser } from "@shared/models/auth";
import { db } from "../../db";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";

const SALT_ROUNDS = 10;

export interface IAuthStorage {
  getUser(id: string): Promise<PublicAdminUser | undefined>;
  getUserByEmail(email: string): Promise<AdminUser | undefined>;
  getAllUsers(): Promise<PublicAdminUser[]>;
  createUser(email: string, displayName: string, password: string, role?: string): Promise<PublicAdminUser>;
  updateUser(id: string, data: { email?: string; displayName?: string; role?: string; isActive?: boolean }): Promise<PublicAdminUser | undefined>;
  updatePassword(id: string, newPassword: string): Promise<boolean>;
  deleteUser(id: string): Promise<boolean>;
  verifyPassword(email: string, password: string): Promise<AdminUser | null>;
  updateLastLogin(id: string): Promise<void>;
}

function toPublicUser(user: AdminUser): PublicAdminUser {
  const { passwordHash, ...publicUser } = user;
  return publicUser;
}

class AuthStorage implements IAuthStorage {
  async getUser(id: string): Promise<PublicAdminUser | undefined> {
    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
    return user ? toPublicUser(user) : undefined;
  }

  async getUserByEmail(email: string): Promise<AdminUser | undefined> {
    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.email, email));
    return user;
  }

  async getAllUsers(): Promise<PublicAdminUser[]> {
    const users = await db.select().from(adminUsers);
    return users.map(toPublicUser);
  }

  async createUser(email: string, displayName: string, password: string, role: string = "admin"): Promise<PublicAdminUser> {
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const [user] = await db
      .insert(adminUsers)
      .values({ email, displayName, passwordHash, role })
      .returning();
    return toPublicUser(user);
  }

  async updateUser(id: string, data: { email?: string; displayName?: string; role?: string; isActive?: boolean }): Promise<PublicAdminUser | undefined> {
    const [user] = await db
      .update(adminUsers)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(adminUsers.id, id))
      .returning();
    return user ? toPublicUser(user) : undefined;
  }

  async updatePassword(id: string, newPassword: string): Promise<boolean> {
    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    const result = await db
      .update(adminUsers)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(adminUsers.id, id))
      .returning();
    return result.length > 0;
  }

  async deleteUser(id: string): Promise<boolean> {
    const result = await db
      .delete(adminUsers)
      .where(eq(adminUsers.id, id))
      .returning();
    return result.length > 0;
  }

  async verifyPassword(email: string, password: string): Promise<AdminUser | null> {
    const user = await this.getUserByEmail(email);
    if (!user || !user.isActive) {
      return null;
    }
    const isValid = await bcrypt.compare(password, user.passwordHash);
    return isValid ? user : null;
  }

  async updateLastLogin(id: string): Promise<void> {
    await db
      .update(adminUsers)
      .set({ lastLoginAt: new Date() })
      .where(eq(adminUsers.id, id));
  }
}

export const authStorage = new AuthStorage();
