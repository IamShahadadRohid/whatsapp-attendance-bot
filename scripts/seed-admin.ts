
import { hashPassword } from "../../common/security/password.js";
import mongoose from "mongoose";

import { env } from "../src/config/env.js";

import { AdminModel } from "../src/modules/auth/admin.model.js";
import { PlatformUserModel } from "../src/modules/platform/users/platform-user.model.js";
import { PLATFORM_PERMISSIONS } from "../src/modules/platform/permissions/platform-permissions.js";

async function seedAdmin() {
  try {
    const fullName = process.env.SEED_ADMIN_NAME?.trim();
    const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD;

    if (!fullName || !email || !password) {
      throw new Error(
        "Set SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, and SEED_ADMIN_PASSWORD.",
      );
    }

    if (fullName.length < 2 || fullName.length > 100) {
      throw new Error(
        "SEED_ADMIN_NAME must contain between 2 and 100 characters.",
      );
    }

    if (password.length < 12 || password.length > 128) {
      throw new Error(
        "SEED_ADMIN_PASSWORD must contain between 12 and 128 characters.",
      );
    }

    const mongoUri = env.MONGODB_URI;

    if (!mongoUri) {
      throw new Error(
        "MONGODB_URI is required to seed the platform owner.",
      );
    }

    await mongoose.connect(mongoUri);

    // Ensure unique email and single-owner indexes exist.
    await PlatformUserModel.init();

    if (await AdminModel.exists({ role: "super_admin" })) {
      throw new Error(
        "A legacy super_admin exists. Run the migration script instead.",
      );
    }

    if (await PlatformUserModel.exists({ role: "platform_owner" })) {
      throw new Error(
        "A platform owner already exists. Seeding cancelled.",
      );
    }

    if (await PlatformUserModel.exists({ email })) {
      throw new Error(
        "A platform user with this email already exists.",
      );
    }

    const passwordHash = await hashPassword(password);

    const platformOwner = await PlatformUserModel.create({
      fullName,
      email,
      passwordHash,
      role: "platform_owner",
      permissions: [...PLATFORM_PERMISSIONS],
      isActive: true,
    });

    console.log("Platform owner created successfully.");
    console.log("Platform owner ID:", platformOwner.id);
    console.log("Platform owner email:", platformOwner.email);
  } catch (error) {
    console.error(
      "Failed to seed platform owner:",
      error instanceof Error ? error.message : error,
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

void seedAdmin();
