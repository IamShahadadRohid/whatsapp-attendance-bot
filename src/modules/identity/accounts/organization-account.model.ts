import { Schema, model, type InferSchemaType } from "mongoose";

export const ORGANIZATION_ACCOUNT_STATUSES = [
  "active",
  "inactive",
  "suspended",
] as const;

const organizationAccountSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      immutable: true,
    },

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

    roleId: {
      type: Schema.Types.ObjectId,
      ref: "OrganizationRole",
      required: true,
    },

    status: {
      type: String,
      enum: ORGANIZATION_ACCOUNT_STATUSES,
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
    collection: "organization_accounts",
  },
);

// Login is email-based and does not accept an organization selector.
// This requires globally unique organization-account email addresses.
// Existing data must pass the duplicate audit before migration.
organizationAccountSchema.index(
  {
    normalizedEmail: 1,
  },
  {
    unique: true,
    name: "unique_organization_account_normalized_email",
  },
);

organizationAccountSchema.index(
  {
    organizationId: 1,
    status: 1,
    createdAt: -1,
  },
  {
    name: "organization_account_listing",
  },
);

organizationAccountSchema.index(
  {
    organizationId: 1,
    roleId: 1,
    status: 1,
  },
  {
    name: "organization_account_role_lookup",
  },
);

export type OrganizationAccount = InferSchemaType<
  typeof organizationAccountSchema
>;

export type OrganizationAccountStatus =
  (typeof ORGANIZATION_ACCOUNT_STATUSES)[number];

export const OrganizationAccountModel = model(
  "OrganizationAccount",
  organizationAccountSchema,
);