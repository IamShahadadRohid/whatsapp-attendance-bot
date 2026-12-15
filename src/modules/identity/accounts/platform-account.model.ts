import { Schema, model, type InferSchemaType } from "mongoose";

export const PLATFORM_ACCOUNT_ROLES = [
  "owner",
  "admin",
  "support",
] as const;

export const PLATFORM_ACCOUNT_STATUSES = [
  "active",
  "inactive",
  "suspended",
] as const;

const platformAccountSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },

    normalizedEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: PLATFORM_ACCOUNT_ROLES,
      required: true,
    },

    status: {
      type: String,
      enum: PLATFORM_ACCOUNT_STATUSES,
      required: true,
      default: "active",
    },

    passwordChangedAt: {
      type: Date,
      default: undefined,
    },

    lastLoginAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "platform_accounts",
  },
);

// Platform login uses email without an organization selector.
// Email must therefore be unique within the platform account collection.
platformAccountSchema.index(
  {
    normalizedEmail: 1,
  },
  {
    unique: true,
    name: "unique_platform_account_normalized_email",
  },
);

platformAccountSchema.index(
  {
    role: 1,
    status: 1,
    createdAt: -1,
  },
  {
    name: "platform_account_role_status_created_at",
  },
);

platformAccountSchema.index(
  {
    status: 1,
    lastLoginAt: -1,
  },
  {
    name: "platform_account_status_last_login",
  },
);

export type PlatformAccount = InferSchemaType<
  typeof platformAccountSchema
>;

export type PlatformAccountRole =
  (typeof PLATFORM_ACCOUNT_ROLES)[number];

export type PlatformAccountStatus =
  (typeof PLATFORM_ACCOUNT_STATUSES)[number];

export const PlatformAccountModel = model(
  "PlatformAccount",
  platformAccountSchema,
);