
import { Types } from "mongoose";

import {
  PlatformAccountModel,
} from "../accounts/platform-account.model.js";

import {
  OrganizationAccountModel,
} from "../accounts/organization-account.model.js";

import {
  EmployeeAccountModel,
} from "../accounts/employee-account.model.js";

import {
  passwordService,
} from "../credentials/password.service.js";

import {
  sessionService,
} from "../sessions/session.service.js";

import {
  EmployeeModel,
} from "../../employees/employee.model.js";

import {
  PlatformOrganizationModel,
} from "../../platform/organizations/platform-organization.model.js";

import {
  issueAccessToken,
} from "./access-token.service.js";

/**
 * Generic authentication failure.
 *
 * Controllers should return the same public error message
 * for unknown accounts, incorrect passwords, and unavailable
 * accounts to avoid revealing account existence or status.
 */
export class AuthenticationError extends Error {
  constructor(
    message = "Invalid credentials or account is unavailable.",
  ) {
    super(message);
    this.name = "AuthenticationError";
  }
}

export interface AuthenticationRequestMetadata {
  userAgent?: string;
  ipAddress?: string;
}

interface BaseLoginInput {
  password: string;
  metadata?: AuthenticationRequestMetadata;
}

export interface PlatformLoginInput extends BaseLoginInput {
  email: string;
}

export interface OrganizationLoginInput extends BaseLoginInput {
  email: string;
}

export interface EmployeeLoginInput extends BaseLoginInput {
  phoneNumber: string;
}

interface AuthenticationTokens {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  expiresAt: Date;
}

export type AuthenticationResult =
  | (AuthenticationTokens & {
      account: {
        accountType: "platform";
        accountId: string;
        fullName: string;
        role: "owner" | "admin" | "support";
      };
    })
  | (AuthenticationTokens & {
      account: {
        accountType: "organization";
        accountId: string;
        organizationId: string;
        fullName: string;
        roleId: string;
      };
    })
  | (AuthenticationTokens & {
      account: {
        accountType: "employee";
        accountId: string;
        organizationId: string;
        employeeProfileId: string;
        fullName: string;
        mustChangePassword: boolean;
      };
    });

type CompleteLoginInput = {
  accountId: Types.ObjectId;
  metadata?: AuthenticationRequestMetadata;
  updateLastLogin: () => Promise<boolean>;
} & (
  | {
      accountType: "platform";
    }
  | {
      accountType: "organization" | "employee";
      organizationId: Types.ObjectId;
    }
);

function normalizeEmail(email: string): string {
  if (typeof email !== "string") {
    throw new AuthenticationError();
  }

  const normalized = email.trim().toLowerCase();

  if (!normalized || normalized.length > 254) {
    throw new AuthenticationError();
  }

  return normalized;
}

/**
 * Phone numbers must use the same canonical format
 * when Employee Accounts are created and when employees log in.
 *
 * This function intentionally trims whitespace only.
 * It does not guess country codes or rewrite phone numbers.
 */
function normalizePhoneNumber(phoneNumber: string): string {
  if (typeof phoneNumber !== "string") {
    throw new AuthenticationError();
  }

  const normalized = phoneNumber.trim();

  if (!normalized || normalized.length > 30) {
    throw new AuthenticationError();
  }

  return normalized;
}

function normalizeMetadata(
  metadata?: AuthenticationRequestMetadata,
): AuthenticationRequestMetadata {
  return {
    ...(metadata?.userAgent !== undefined
      ? { userAgent: metadata.userAgent.slice(0, 1000) }
      : {}),
    ...(metadata?.ipAddress !== undefined
      ? { ipAddress: metadata.ipAddress.slice(0, 100) }
      : {}),
  };
}

/**
 * Verifies a password and upgrades its Argon2id parameters
 * when necessary.
 *
 * The replacement operation must compare the old hash
 * before updating, preventing a concurrent password change
 * from being overwritten.
 *
 * Returns the effective password hash, or null if verification
 * fails or the account changed during the operation.
 */
async function verifyAndUpgradePassword(
  password: string,
  storedHash: string,
  replaceHash: (newHash: string) => Promise<boolean>,
): Promise<string | null> {
  if (
    typeof password !== "string" ||
    password.length === 0 ||
    [...password].length > 128
  ) {
    return null;
  }

  const verification = await passwordService.verifyPassword(
    password,
    storedHash,
  );

  if (!verification.valid) {
    return null;
  }

  if (!verification.needsRehash) {
    return storedHash;
  }

  const replacementHash =
    await passwordService.hashPassword(password);

  const replaced = await replaceHash(replacementHash);

  if (!replaced) {
    return null;
  }

  return replacementHash;
}

/**
 * Creates a persistent session and issues an access token.
 *
 * The refresh token is returned to the controller so it can
 * be placed in a Secure, HttpOnly cookie.
 *
 * It must never be included in the JSON response.
 */
async function completeLogin(
  input: CompleteLoginInput,
): Promise<AuthenticationTokens> {
  const metadata = normalizeMetadata(input.metadata);

  const session = await sessionService.createSession({
    accountType: input.accountType,
    accountId: input.accountId,
    ...(input.accountType !== "platform"
      ? { organizationId: input.organizationId }
      : {}),
    ...(metadata.userAgent !== undefined
      ? { userAgent: metadata.userAgent }
      : {}),
    ...(metadata.ipAddress !== undefined
      ? { ipAddress: metadata.ipAddress }
      : {}),
  });

  try {
    const accountStillActive = await input.updateLastLogin();

    if (!accountStillActive) {
      throw new AuthenticationError();
    }

    const accessToken =
      input.accountType === "platform"
        ? issueAccessToken({
            accountType: "platform",
            accountId: input.accountId.toString(),
            sessionId: session.sessionId.toString(),
          })
        : issueAccessToken({
            accountType: input.accountType,
            accountId: input.accountId.toString(),
            sessionId: session.sessionId.toString(),
            organizationId: input.organizationId.toString(),
          });

    return {
      accessToken,
      refreshToken: session.refreshToken,
      sessionId: session.sessionId.toString(),
      expiresAt: session.expiresAt,
    };
  } catch (error) {
    // Do not leave a usable session if login completion fails.
    await sessionService.revokeSession({
      sessionId: session.sessionId,
      accountType: input.accountType,
      accountId: input.accountId,
      reason: "security_action",
    });

    throw error;
  }
}

export class AuthenticationService {
  /**
   * Platform login:
   * Email + password.
   *
   * Platform accounts do not receive organization context.
   */
  async loginPlatform(
    input: PlatformLoginInput,
  ): Promise<AuthenticationResult> {
    const normalizedEmail = normalizeEmail(input.email);

    const account = await PlatformAccountModel.findOne({
      normalizedEmail,
    }).select("+passwordHash");

    if (!account || account.status !== "active") {
      throw new AuthenticationError();
    }

    const effectivePasswordHash =
      await verifyAndUpgradePassword(
        input.password,
        account.passwordHash,
        async (newHash) => {
          const result = await PlatformAccountModel.updateOne(
            {
              _id: account._id,
              passwordHash: account.passwordHash,
              status: "active",
            },
            {
              $set: {
                passwordHash: newHash,
              },
            },
          );

          return result.modifiedCount === 1;
        },
      );

    if (!effectivePasswordHash) {
      throw new AuthenticationError();
    }

    const tokens = await completeLogin({
      accountType: "platform",
      accountId: account._id,
      ...(input.metadata !== undefined
  ? { metadata: input.metadata }
  : {}),
      updateLastLogin: async () => {
        const result = await PlatformAccountModel.updateOne(
          {
            _id: account._id,
            passwordHash: effectivePasswordHash,
            status: "active",
          },
          {
            $set: {
              lastLoginAt: new Date(),
            },
          },
        );

        return result.matchedCount === 1;
      },
    });

    return {
      ...tokens,
      account: {
        accountType: "platform",
        accountId: account._id.toString(),
        fullName: account.fullName,
        role: account.role,
      },
    };
  }

  /**
   * Organization login:
   * Email + password.
   *
   * Each Organization Account belongs to one organization.
   * The organization ID is taken from the account record,
   * never from client input.
   */
  async loginOrganization(
    input: OrganizationLoginInput,
  ): Promise<AuthenticationResult> {
    const normalizedEmail = normalizeEmail(input.email);

    const account = await OrganizationAccountModel.findOne({
      normalizedEmail,
    }).select("+passwordHash");

    if (!account || account.status !== "active") {
      throw new AuthenticationError();
    }

    const organization =
      await PlatformOrganizationModel.findOne({
        _id: account.organizationId,
        status: "active",
      }).select("_id");

    if (!organization) {
      throw new AuthenticationError();
    }

    const effectivePasswordHash =
      await verifyAndUpgradePassword(
        input.password,
        account.passwordHash,
        async (newHash) => {
          const result = await OrganizationAccountModel.updateOne(
            {
              _id: account._id,
              passwordHash: account.passwordHash,
              status: "active",
              organizationId: account.organizationId,
            },
            {
              $set: {
                passwordHash: newHash,
              },
            },
          );

          return result.modifiedCount === 1;
        },
      );

    if (!effectivePasswordHash) {
      throw new AuthenticationError();
    }

    const tokens = await completeLogin({
      accountType: "organization",
      accountId: account._id,
      organizationId: account.organizationId,
      ...(input.metadata !== undefined
  ? { metadata: input.metadata }
  : {}),
      updateLastLogin: async () => {
        const activeOrganization =
          await PlatformOrganizationModel.exists({
            _id: account.organizationId,
            status: "active",
          });

        if (!activeOrganization) {
          return false;
        }

        const result = await OrganizationAccountModel.updateOne(
          {
            _id: account._id,
            passwordHash: effectivePasswordHash,
            status: "active",
            organizationId: account.organizationId,
          },
          {
            $set: {
              lastLoginAt: new Date(),
            },
          },
        );

        return result.matchedCount === 1;
      },
    });

    return {
      ...tokens,
      account: {
        accountType: "organization",
        accountId: account._id.toString(),
        organizationId: account.organizationId.toString(),
        fullName: account.fullName,
        roleId: account.roleId.toString(),
      },
    };
  }

  /**
   * Employee login:
   * Phone number + password.
   *
   * The Employee Account must link to an active Employee
   * profile belonging to the same organization.
   */
  async loginEmployee(
    input: EmployeeLoginInput,
  ): Promise<AuthenticationResult> {
    const normalizedPhoneNumber =
      normalizePhoneNumber(input.phoneNumber);

    const account = await EmployeeAccountModel.findOne({
      normalizedPhoneNumber,
    }).select("+passwordHash");

    if (!account || account.status !== "active") {
      throw new AuthenticationError();
    }

    const employee = await EmployeeModel.findOne({
      _id: account.employeeProfileId,
      organizationId: account.organizationId,
      isActive: true,
    }).select("_id fullName organizationId");

    if (!employee) {
      throw new AuthenticationError();
    }

    const organization =
      await PlatformOrganizationModel.findOne({
        _id: account.organizationId,
        status: "active",
      }).select("_id");

    if (!organization) {
      throw new AuthenticationError();
    }

    const effectivePasswordHash =
      await verifyAndUpgradePassword(
        input.password,
        account.passwordHash,
        async (newHash) => {
          const result = await EmployeeAccountModel.updateOne(
            {
              _id: account._id,
              passwordHash: account.passwordHash,
              status: "active",
              organizationId: account.organizationId,
              employeeProfileId: account.employeeProfileId,
            },
            {
              $set: {
                passwordHash: newHash,
              },
            },
          );

          return result.modifiedCount === 1;
        },
      );

    if (!effectivePasswordHash) {
      throw new AuthenticationError();
    }

    const tokens = await completeLogin({
      accountType: "employee",
      accountId: account._id,
      organizationId: account.organizationId,
      ...(input.metadata !== undefined
  ? { metadata: input.metadata }
  : {}),
      updateLastLogin: async () => {
        const [activeOrganization, activeEmployee] =
          await Promise.all([
            PlatformOrganizationModel.exists({
              _id: account.organizationId,
              status: "active",
            }),
            EmployeeModel.exists({
              _id: account.employeeProfileId,
              organizationId: account.organizationId,
              isActive: true,
            }),
          ]);

        if (!activeOrganization || !activeEmployee) {
          return false;
        }

        const result = await EmployeeAccountModel.updateOne(
          {
            _id: account._id,
            passwordHash: effectivePasswordHash,
            status: "active",
            organizationId: account.organizationId,
            employeeProfileId: account.employeeProfileId,
          },
          {
            $set: {
              lastLoginAt: new Date(),
            },
          },
        );

        return result.matchedCount === 1;
      },
    });

    return {
      ...tokens,
      account: {
        accountType: "employee",
        accountId: account._id.toString(),
        organizationId: account.organizationId.toString(),
        employeeProfileId: account.employeeProfileId.toString(),
        fullName: employee.fullName,
        mustChangePassword: account.mustChangePassword,
      },
    };
  }
}

export const authenticationService =
  new AuthenticationService();
