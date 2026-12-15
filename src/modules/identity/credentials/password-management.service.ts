
import mongoose from "mongoose";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { PlatformAccountModel } from "../accounts/platform-account.model.js";
import { OrganizationAccountModel } from "../accounts/organization-account.model.js";
import { EmployeeAccountModel } from "../accounts/employee-account.model.js";

import {
  passwordService,
  PasswordPolicyError,
} from "./password.service.js";

import type { IdentityContext } from "../authentication/identity-auth.middleware.js";

import { SessionModel } from "../sessions/session.model.js";
import { RefreshTokenModel } from "../sessions/refresh-token.service.js";

export interface ChangeOwnPasswordInput {
  currentPassword: string;
  newPassword: string;
}

function unauthenticated(): AppError {
  return new AppError(
    ERROR_MESSAGES.UNAUTHENTICATED,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.UNAUTHENTICATED,
  );
}

function incorrectCurrentPassword(): AppError {
  return new AppError(
    ERROR_MESSAGES.INCORRECT_CURRENT_PASSWORD,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.INCORRECT_CURRENT_PASSWORD,
  );
}

function passwordUnchanged(): AppError {
  return new AppError(
    ERROR_MESSAGES.PASSWORD_UNCHANGED,
    HTTP_STATUS.BAD_REQUEST,
    ERROR_CODES.PASSWORD_UNCHANGED,
  );
}

function updateConflict(): AppError {
  return new AppError(
    ERROR_MESSAGES.PASSWORD_UPDATE_CONFLICT,
    HTTP_STATUS.CONFLICT,
    ERROR_CODES.PASSWORD_UPDATE_CONFLICT,
  );
}

async function findCurrentPasswordHash(
  identity: IdentityContext,
): Promise<string> {
  if (identity.accountType === "platform") {
    const account = await PlatformAccountModel.findOne({
      _id: identity.accountId,
      status: "active",
    }).select("+passwordHash");

    if (!account) {
      throw unauthenticated();
    }

    return account.passwordHash;
  }

  if (identity.accountType === "organization") {
    const account = await OrganizationAccountModel.findOne({
      _id: identity.accountId,
      organizationId: identity.organizationId,
      status: "active",
    }).select("+passwordHash");

    if (!account) {
      throw unauthenticated();
    }

    return account.passwordHash;
  }

  const account = await EmployeeAccountModel.findOne({
    _id: identity.accountId,
    organizationId: identity.organizationId,
    employeeProfileId: identity.employeeProfileId,
    status: "active",
  }).select("+passwordHash");

  if (!account) {
    throw unauthenticated();
  }

  return account.passwordHash;
}

async function ensureCurrentSessionIsActive(
  identity: IdentityContext,
  now: Date,
  transaction: mongoose.ClientSession,
): Promise<void> {
  const activeSession = await SessionModel.exists({
    _id: identity.sessionId,
    accountType: identity.accountType,
    accountId: identity.accountId,
    ...(identity.accountType !== "platform"
      ? { organizationId: identity.organizationId }
      : {}),
    expiresAt: { $gt: now },
    $or: [
      { revokedAt: { $exists: false } },
      { revokedAt: null },
    ],
  }).session(transaction);

  if (!activeSession) {
    throw unauthenticated();
  }
}

async function updateAccountPassword(
  identity: IdentityContext,
  currentPasswordHash: string,
  newPasswordHash: string,
  changedAt: Date,
  transaction: mongoose.ClientSession,
): Promise<void> {
  const update = {
    $set: {
      passwordHash: newPasswordHash,
      passwordChangedAt: changedAt,
    },
  };

  let result;

  if (identity.accountType === "platform") {
    result = await PlatformAccountModel.updateOne(
      {
        _id: identity.accountId,
        status: "active",
        passwordHash: currentPasswordHash,
      },
      update,
      { session: transaction },
    );
  } else if (identity.accountType === "organization") {
    result = await OrganizationAccountModel.updateOne(
      {
        _id: identity.accountId,
        organizationId: identity.organizationId,
        status: "active",
        passwordHash: currentPasswordHash,
      },
      update,
      { session: transaction },
    );
  } else {
    result = await EmployeeAccountModel.updateOne(
      {
        _id: identity.accountId,
        organizationId: identity.organizationId,
        employeeProfileId: identity.employeeProfileId,
        status: "active",
        passwordHash: currentPasswordHash,
      },
      {
        $set: {
          passwordHash: newPasswordHash,
          passwordChangedAt: changedAt,
          mustChangePassword: false,
        },
      },
      { session: transaction },
    );
  }

  // Compare-and-set prevents overwriting a password that changed
  // after the current password was initially verified.
  if (result.modifiedCount !== 1) {
    throw updateConflict();
  }
}

async function revokeAllAccountSessions(
  identity: IdentityContext,
  revokedAt: Date,
  transaction: mongoose.ClientSession,
): Promise<number> {
  const accountFilter = {
    accountType: identity.accountType,
    accountId: identity.accountId,
  };

  const activeSessions = await SessionModel.find({
    ...accountFilter,
    $or: [
      { revokedAt: { $exists: false } },
      { revokedAt: null },
    ],
  })
    .select("_id tokenFamilyId")
    .session(transaction)
    .lean();

  if (activeSessions.length === 0) {
    return 0;
  }

  const sessionIds = activeSessions.map(
    (session) => session._id,
  );

  const tokenFamilyIds = [
    ...new Set(
      activeSessions.map((session) => session.tokenFamilyId),
    ),
  ];

  // Revoke all active sessions belonging to this account.
  const sessionUpdate = await SessionModel.updateMany(
    {
      ...accountFilter,
      _id: { $in: sessionIds },
      $or: [
        { revokedAt: { $exists: false } },
        { revokedAt: null },
      ],
    },
    {
      $set: {
        revokedAt,
        revocationReason: "password_changed",
      },
    },
    { session: transaction },
  );

  // Revoke every refresh token belonging to those sessions.
  await RefreshTokenModel.updateMany(
    {
      tokenFamilyId: { $in: tokenFamilyIds },
      $or: [
        { revokedAt: { $exists: false } },
        { revokedAt: null },
      ],
    },
    {
      $set: {
        revokedAt,
      },
    },
    { session: transaction },
  );

  return sessionUpdate.modifiedCount;
}

export class PasswordManagementService {
  async changeOwnPassword(
    identity: IdentityContext,
    input: ChangeOwnPasswordInput,
  ): Promise<{ sessionsRevoked: number }> {
    // Load the current password hash for the authenticated account.
    const currentPasswordHash =
      await findCurrentPasswordHash(identity);

    // Verify the supplied current password.
    const currentPasswordResult =
      await passwordService.verifyPassword(
        input.currentPassword,
        currentPasswordHash,
      );

    if (!currentPasswordResult.valid) {
      throw incorrectCurrentPassword();
    }

    // Do not allow the same password to be reused.
    const newPasswordMatchesCurrent =
      await passwordService.verifyPassword(
        input.newPassword,
        currentPasswordHash,
      );

    if (newPasswordMatchesCurrent.valid) {
      throw passwordUnchanged();
    }

    // Hash the new password before opening the database transaction.
    let newPasswordHash: string;

    try {
      newPasswordHash = await passwordService.hashPassword(
        input.newPassword,
      );
    } catch (error) {
      if (error instanceof PasswordPolicyError) {
        throw new AppError(
          error.message,
          HTTP_STATUS.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }

      throw error;
    }

    const transaction = await mongoose.startSession();
    const changedAt = new Date();

    try {
      const transactionResult =
        await transaction.withTransaction(async () => {
          // The current session must still be active.
          await ensureCurrentSessionIsActive(
            identity,
            changedAt,
            transaction,
          );

          // Update the password using the previously verified hash.
          // If another request changed it, this operation conflicts.
          await updateAccountPassword(
            identity,
            currentPasswordHash,
            newPasswordHash,
            changedAt,
            transaction,
          );

          // Revoke all sessions and refresh-token families atomically.
          return revokeAllAccountSessions(
            identity,
            changedAt,
            transaction,
          );
        });

      return {
        sessionsRevoked: transactionResult ?? 0,
      };
    } finally {
      await transaction.endSession();
    }
  }
}

export const passwordManagementService =
  new PasswordManagementService();
