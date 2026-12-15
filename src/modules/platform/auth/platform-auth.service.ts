
import jwt from "jsonwebtoken";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";
import {
  verifyPassword,
} from "../../../common/security/password.js";

import { env } from "../../../config/env.js";

import { APP_NAME } from "../../../constants/app.constants.js";
import { AUTH_TOKEN } from "../../../constants/auth.constants.js";

import { PlatformUserModel } from "../users/platform-user.model.js";
import type { PlatformPermission } from "../permissions/platform-permissions.js";

interface PlatformLoginInput {
  email: string;
  password: string;
}

export async function loginPlatformUser(input: PlatformLoginInput) {
  const platformUser = await PlatformUserModel.findOne({
    email: input.email.trim().toLowerCase(),
  }).select("+passwordHash");

  if (!platformUser || !platformUser.isActive) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const passwordMatches = await verifyPassword(
    platformUser.passwordHash,
    input.password,
  );

  if (!passwordMatches) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const accessToken = jwt.sign(
    {
      accountType: "platform",
      role: platformUser.role,
      tokenVersion: platformUser.tokenVersion,
    },
    env.JWT_SECRET,
    {
      subject: platformUser.id,
      issuer: APP_NAME,
      audience: APP_NAME,
      expiresIn: AUTH_TOKEN.ACCESS_TOKEN_EXPIRES_IN,
    },
  );

  return {
    accessToken,
    tokenType: AUTH_TOKEN.TYPE,
    expiresIn: AUTH_TOKEN.ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    platformUser: {
      id: platformUser.id,
      fullName: platformUser.fullName,
      email: platformUser.email,
      role: platformUser.role,
      permissions: platformUser.permissions as PlatformPermission[],
    },
  };
}

export async function logoutPlatformUser(platformUserId: string) {
  const result = await PlatformUserModel.updateOne(
    {
      _id: platformUserId,
      isActive: true,
    },
    {
      $inc: {
        tokenVersion: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(
      ERROR_MESSAGES.UNAUTHENTICATED,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHENTICATED,
    );
  }

  return {
    message: "Logged out successfully. Please log in again to continue.",
  };
}
