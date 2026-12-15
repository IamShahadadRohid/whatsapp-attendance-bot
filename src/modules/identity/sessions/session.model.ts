import { Schema, model, type InferSchemaType } from "mongoose";

export const SESSION_ACCOUNT_TYPES = [
  "platform",
  "organization",
  "employee",
] as const;

export const SESSION_REVOCATION_REASONS = [
  "logout",
  "logout_all",
  "password_changed",
  "password_reset",
  "account_suspended",
  "account_deactivated",
  "access_removed",
  "refresh_token_reuse",
  "security_action",
] as const;

const sessionSchema = new Schema(
  {
    accountType: {
      type: String,
      enum: SESSION_ACCOUNT_TYPES,
      required: true,
      immutable: true,
    },

    // Polymorphic reference:
    // platform   -> PlatformAccount
    // organization -> OrganizationAccount
    // employee   -> EmployeeAccount
    accountId: {
      type: Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },

    // Required for organization and employee sessions.
    // Platform sessions must not contain an organization context.
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      default: undefined,
      immutable: true,
    },

    // Hash of the current opaque refresh token.
    // Never store the raw refresh token.
    refreshTokenHash: {
      type: String,
      required: true,
      select: false,
    },

    // Shared identifier for refresh-token reuse detection.
    tokenFamilyId: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
      maxlength: 100,
    },

    lastUsedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },

    // Absolute expiration. Refreshing a session must never extend it.
    expiresAt: {
      type: Date,
      required: true,
    },

    revokedAt: {
      type: Date,
      default: undefined,
    },

    revocationReason: {
      type: String,
      enum: SESSION_REVOCATION_REASONS,
      default: undefined,
    },

    replacedBySessionId: {
      type: Schema.Types.ObjectId,
      ref: "Session",
      default: undefined,
    },

    userAgent: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: undefined,
    },

    ipAddress: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "sessions",
  },
);

// Organization and employee sessions must have organization context.
// Platform sessions must remain outside organization context.
sessionSchema.pre("validate", function () {
  if (
    (this.accountType === "organization" ||
      this.accountType === "employee") &&
    !this.organizationId
  ) {
    this.invalidate(
      "organizationId",
      "Organization and employee sessions require an organization ID.",
    );
  }

  if (
    this.accountType === "platform" &&
    this.organizationId
  ) {
    this.invalidate(
      "organizationId",
      "Platform sessions cannot contain an organization ID.",
    );
  }

  if (
    this.revocationReason &&
    !this.revokedAt
  ) {
    this.invalidate(
      "revocationReason",
      "A revocation reason requires a revokedAt timestamp.",
    );
  }
});

// A refresh-token hash must identify only one session.
sessionSchema.index(
  {
    refreshTokenHash: 1,
  },
  {
    unique: true,
    name: "unique_session_refresh_token_hash",
  },
);

// Find sessions belonging to a particular account.
sessionSchema.index(
  {
    accountType: 1,
    accountId: 1,
    revokedAt: 1,
    expiresAt: 1,
  },
  {
    name: "session_account_status_lookup",
  },
);

// Find every session in a refresh-token family.
sessionSchema.index(
  {
    tokenFamilyId: 1,
    revokedAt: 1,
  },
  {
    name: "session_token_family_lookup",
  },
);

// Support expiration checks and cleanup jobs.
// This is deliberately not a TTL index: session history should remain
// available for security auditing and investigation.
sessionSchema.index(
  {
    expiresAt: 1,
  },
  {
    name: "session_expiration_lookup",
  },
);

export type Session = InferSchemaType<typeof sessionSchema>;

export type SessionAccountType =
  (typeof SESSION_ACCOUNT_TYPES)[number];

export type SessionRevocationReason =
  (typeof SESSION_REVOCATION_REASONS)[number];

export const SessionModel = model(
  "Session",
  sessionSchema,
);