import bcrypt from "bcrypt";
import { nanoid } from "nanoid";
import { PlatformUserModel } from "./models/PlatformUser";

export async function seedPlatformUsers() {
  try {
    console.log("🌱 Seeding platform users...");

    const adminUsers = [
      { username: "admin", password: "supersecrettt", email: "admin@example.com", role: "admin" as const },
      { username: "bruno", password: "bruno123", email: "bruno@example.com", role: "admin" as const },
    ];

    for (const userData of adminUsers) {
      const existingUser = await PlatformUserModel.findOne({ username: userData.username });
      if (existingUser) {
        console.log(`✓ User ${userData.username} already exists`);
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
    }

    console.log("✅ Platform users seeded successfully");
  } catch (error) {
    console.error("❌ Error seeding platform users:", error);
    throw error;
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  seedPlatformUsers()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
