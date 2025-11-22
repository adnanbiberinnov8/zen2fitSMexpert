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
      try {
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
      } catch (userError: any) {
        console.error(`⚠️  Failed to create/check user ${userData.username}:`, userError.message);
        // Continue with next user - don't crash the app
      }
    }

    console.log("✅ Platform users seeded successfully");
  } catch (error: any) {
    console.error("❌ Error seeding platform users:", error.message);
    // Don't throw - seeding failures shouldn't crash the app
    console.error("   Continuing without seeding - you may need to create users manually");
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
