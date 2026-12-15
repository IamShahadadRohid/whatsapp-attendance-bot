import { Schema, model, type InferSchemaType } from "mongoose";

export const EMPLOYEE_ACCOUNT_STATUSES = [
  "active",
  "inactive",
  "suspended",
  "pending",
] as const;

const employeeAccountSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      immutable: true,
    },

    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "EmployeeProfile",
      required: true,
      immutable: true,
    },

    phoneNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },

    normalizedPhoneNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    status: {
      type: String,
      enum: EMPLOYEE_ACCOUNT_STATUSES,
      required: true,
      default: "pending",
    },

    mustChangePassword: {
      type: Boolean,
      required: true,
      default: false,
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
    collection: "employee_accounts",
  },
);

// An Employee Profile can have at most one active Employee Account.
employeeAccountSchema.index(
  {
    employeeProfileId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      status: "active",
    },
    name: "unique_active_employee_account_per_profile",
  },
);

// Employee login uses phone number without an organization selector.
// Phone numbers must therefore be globally unique among employee accounts.
// Existing phone numbers must pass the duplicate audit before migration.
employeeAccountSchema.index(
  {
    normalizedPhoneNumber: 1,
  },
  {
    unique: true,
    name: "unique_employee_account_normalized_phone",
  },
);

employeeAccountSchema.index(
  {
    organizationId: 1,
    status: 1,
    createdAt: -1,
  },
  {
    name: "organization_employee_account_listing",
  },
);

employeeAccountSchema.index(
  {
    organizationId: 1,
    employeeProfileId: 1,
  },
  {
    name: "employee_account_profile_lookup",
  },
);

export type EmployeeAccount = InferSchemaType<
  typeof employeeAccountSchema
>;

export type EmployeeAccountStatus =
  (typeof EMPLOYEE_ACCOUNT_STATUSES)[number];

export const EmployeeAccountModel = model(
  "EmployeeAccount",
  employeeAccountSchema,
);