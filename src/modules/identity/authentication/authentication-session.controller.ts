
import type {
  Request,
  RequestHandler,
  Response,
} from "express";

import { JsonWebTokenError } from "jsonwebtoken";

import { API_PREFIX } from "../../../constants/api.constants.js";
import { env } from "../../../config/env.js";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { EmployeeAccountModel } from "../accounts/employee-account.model.js";
import { OrganizationAccountModel } from "../accounts/organization-account.model.js";
import { PlatformAccountModel } from "../accounts/platform-account.model.js";

import { OrganizationRoleModel } from "../roles/organization-role.model.js";

import { EmployeeModel } from "../../employees/employee.model.js";
import { PlatformOrganizationModel } from "../../platform/organizations/platform-organization.model.js";

import {
  ACCESS_TOKEN_TTL_SECONDS,
  issueAccessToken,
  verifyAccessToken,
} from "./access-token.service.js";

import { refreshTokenService } from "../sessions/refresh-token.service.js";
import { sessionService } from "../sessions/session.service.js";

import {
  InvalidSessionError,
  RefreshTokenReuseError,
} from "../sessions/session.types.js";



const REFRESH_COOKIE_NAMES = {
  platform: "hrms_platform_refresh",
  organization: "hrms_organization_refresh",
  employee: "hrms_employee_refresh",
} as const;

type AccountType = keyof typeof REFRESH_COOKIE_NAMES;

const REFRESH_COOKIE_PATH = `${API_PREFIX}/identity/auth`;

interface ParsedCookie {
  name: string;
  value: string;
}

interface ValidatedAccount {
  accountType: AccountType;
  accountId: string;
  fullName: string;
  role?: string;
  roleId?: string;
  organizationId?: string;
  employeeProfileId?: string;
  mustChangePassword?: boolean;
}

function isAccountType(value: string): value is AccountType {
  return Object.prototype.hasOwnProperty.call(
    REFRESH_COOKIE_NAMES,
    value,
  );
}

function parseCookies(req: Request): ParsedCookie[] {
  const header = req.headers.cookie;

  if (!header) {
    return [];
  }

  return header.split(";").flatMap((part) => {
    const separatorIndex = part.indexOf("=");

    if (separatorIndex <= 0) {
      return [];
    }

    const name = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();

    if (!name || !value) {
      return [];
    }

    return [{ name, value }];
  });
}

/**
 * Reads exactly one recognized identity refresh cookie.
 *
 * Multiple identity cookies are rejected because the request would
 * otherwise have an ambiguous authentication context.
 */
function getRefreshCookie(
  req: Request,
): { accountType: AccountType; token: string } {
  const cookies = parseCookies(req);

  const matches = cookies.filter((cookie) =>
    Object.values(REFRESH_COOKIE_NAMES).includes(
      cookie.name as (typeof REFRESH_COOKIE_NAMES)[AccountType],
    ),
  );

  if (matches.length !== 1) {
    throw new InvalidSessionError();
  }

  const matchedCookie = matches[0];

  if (!matchedCookie) {
    throw new InvalidSessionError();
  }

  const accountType = (
    Object.entries(REFRESH_COOKIE_NAMES) as [
      AccountType,
      string,
    ][]
  ).find(([, cookieName]) => cookieName === matchedCookie.name)?.[0];

  if (!accountType) {
    throw new InvalidSessionError();
  }

  return {
    accountType,
    token: matchedCookie.value,
  };
}

function appendRefreshCookie(
  res: Response,
  accountType: AccountType,
  token: string,
  expiresAt: Date,
): void {
  const maxAgeSeconds = Math.max(
    0,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );

  const cookieParts = [
    `${REFRESH_COOKIE_NAMES[accountType]}=${token}`,
    "HttpOnly",
    `Path=${REFRESH_COOKIE_PATH}`,
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];

  if (env.NODE_ENV === "production") {
    cookieParts.push("Secure");
  }

  res.append("Set-Cookie", cookieParts.join("; "));
}

function clearRefreshCookie(
  res: Response,
  accountType: AccountType,
): void {
  const cookieParts = [
    `${REFRESH_COOKIE_NAMES[accountType]}=`,
    "HttpOnly",
    `Path=${REFRESH_COOKIE_PATH}`,
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];

  if (env.NODE_ENV === "production") {
    cookieParts.push("Secure");
  }

  res.append("Set-Cookie", cookieParts.join("; "));
}

function clearAllRefreshCookies(res: Response): void {
  for (const accountType of Object.keys(
    REFRESH_COOKIE_NAMES,
  ) as AccountType[]) {
    clearRefreshCookie(res, accountType);
  }
}

/**
 * Clears cookies belonging to other identity types while preserving
 * the cookie being refreshed.
 */
function clearOtherRefreshCookies(
  res: Response,
  activeAccountType: AccountType,
): void {
  for (const accountType of Object.keys(
    REFRESH_COOKIE_NAMES,
  ) as AccountType[]) {
    if (accountType !== activeAccountType) {
      clearRefreshCookie(res, accountType);
    }
  }
}

function unauthorized(): AppError {
  return new AppError(
    ERROR_MESSAGES.UNAUTHENTICATED,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.UNAUTHENTICATED,
  );
}

function getBearerToken(req: Request): string {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    throw unauthorized();
  }

  const token = authorization.slice("Bearer ".length).trim();

  if (!token) {
    throw unauthorized();
  }

  return token;
}

/**
 * Validates that the account and its required related records are
 * still active before issuing a new access token.
 *
 * This deliberately checks current database state instead of trusting
 * the account information contained in the refresh-token request.
 */
async function validateRotatedAccount(
  accountType: AccountType,
  accountId: string,
  organizationId?: string,
): Promise<ValidatedAccount | null> {
  if (accountType === "platform") {
    const account = await PlatformAccountModel.findOne({
      _id: accountId,
      status: "active",
    }).select("_id fullName role");

    if (!account) {
      return null;
    }

    return {
      accountType: "platform",
      accountId: account._id.toString(),
      fullName: account.fullName,
      role: account.role,
    };
  }

  if (!organizationId) {
    return null;
  }

  const organization = await PlatformOrganizationModel.exists({
    _id: organizationId,
    status: "active",
  });

  if (!organization) {
    return null;
  }

  if (accountType === "organization") {
    const account = await OrganizationAccountModel.findOne({
      _id: accountId,
      organizationId,
      status: "active",
    }).select("_id fullName roleId");

    if (!account) {
      return null;
    }

    // The assigned role must exist and belong to this organization.
    const role = await OrganizationRoleModel.exists({
      _id: account.roleId,
      organizationId,
    });

    if (!role) {
      return null;
    }

    return {
      accountType: "organization",
      accountId: account._id.toString(),
      organizationId,
      fullName: account.fullName,
      roleId: account.roleId.toString(),
    };
  }

  const account = await EmployeeAccountModel.findOne({
    _id: accountId,
    organizationId,
    status: "active",
  }).select("_id employeeProfileId mustChangePassword");

  if (!account) {
    return null;
  }

  const employee = await EmployeeModel.findOne({
    _id: account.employeeProfileId,
    organizationId,
    isActive: true,
  }).select("_id fullName");

  if (!employee) {
    return null;
  }

  return {
    accountType: "employee",
    accountId: account._id.toString(),
    organizationId,
    employeeProfileId: employee._id.toString(),
    fullName: employee.fullName,
    mustChangePassword: account.mustChangePassword,
  };
}

/**
 * Revokes a session created by a refresh operation.
 *
 * This is used when the account is no longer eligible to authenticate
 * or when the refreshed session's identity context is inconsistent.
 */
async function revokeRotatedSession(
  sessionId: string,
  accountType: AccountType,
  accountId: string,
  reason: "access_removed" | "security_action",
): Promise<void> {
  await sessionService.revokeSession({
    sessionId,
    accountType,
    accountId,
    reason,
  });
}

/**
 * POST /refresh
 *
 * Rotates the opaque refresh token and issues a new short-lived
 * access token.
 *
 * Important:
 * - The session's absolute expiration is never extended.
 * - The rotated refresh token is returned only through an HttpOnly cookie.
 * - The account and organization are revalidated before access-token issuance.
 * - A successful refresh must not revoke its own session.
 */
export const refreshSessionController: RequestHandler = async (
  req,
  res,
  next,
) => {

  try {
    const cookie = getRefreshCookie(req);

    const rotated =
      await refreshTokenService.rotateRefreshToken(cookie.token);

    const rotatedSessionId = rotated.sessionId.toString();
    const rotatedAccountType = rotated.accountType;
    const rotatedAccountId = rotated.accountId.toString();
    const organizationId = rotated.organizationId?.toString();

    // The cookie name is not an identity source. It must only agree
    // with the account type stored in the server-side session.
    if (rotatedAccountType !== cookie.accountType) {
      try {
        await revokeRotatedSession(
          rotatedSessionId,
          rotatedAccountType,
          rotatedAccountId,
          "security_action",
        );
      } finally {
        clearAllRefreshCookies(res);
      }

      next(unauthorized());
      return;
    }

    let account: ValidatedAccount | null;

    try {
      account = await validateRotatedAccount(
        rotatedAccountType,
        rotatedAccountId,
        organizationId,
      );
    } catch (error) {
      // The refresh token has already been rotated. If current account
      // state cannot be verified, fail closed and revoke this session.
      try {
        await revokeRotatedSession(
          rotatedSessionId,
          rotatedAccountType,
          rotatedAccountId,
          "security_action",
        );
      } catch (revokeError) {
        clearAllRefreshCookies(res);
        next(revokeError);
        return;
      }

      clearAllRefreshCookies(res);
      next(error);
      return;
    }

    if (!account) {
      try {
        await revokeRotatedSession(
          rotatedSessionId,
          rotatedAccountType,
          rotatedAccountId,
          "access_removed",
        );
      } finally {
        clearAllRefreshCookies(res);
      }

      next(unauthorized());
      return;
    }

    const accessToken =
      rotatedAccountType === "platform"
        ? issueAccessToken({
            accountType: "platform",
            accountId: rotatedAccountId,
            sessionId: rotatedSessionId,
          })
        : issueAccessToken({
            accountType: rotatedAccountType,
            accountId: rotatedAccountId,
            sessionId: rotatedSessionId,
            organizationId: organizationId!,
          });

    // Remove stale cookies from other identity contexts, but preserve
    // and replace the cookie for the session being refreshed.
    clearOtherRefreshCookies(res, rotatedAccountType);

    appendRefreshCookie(
      res,
      rotatedAccountType,
      rotated.refreshToken,
      rotated.expiresAt,
    );

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        accessToken,
        tokenType: "Bearer",
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        sessionId: rotatedSessionId,
        expiresAt: rotated.expiresAt,
        account,
      },
    });
  } catch (error) {
    if (
      error instanceof InvalidSessionError ||
      error instanceof RefreshTokenReuseError ||
      error instanceof JsonWebTokenError
    ) {
      // An invalid, expired, ambiguous, or reused refresh token must
      // not remain in the browser.
      clearAllRefreshCookies(res);
      next(unauthorized());
      return;
    }

    next(error);
  }
};

/**
 * POST /logout
 *
 * Revokes only the session identified by the supplied access token.
 * Other account-type cookies are not cleared.
 */
export const logoutSessionController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const claims = verifyAccessToken(getBearerToken(req));

    await sessionService.revokeSession({
      sessionId: claims.sessionId,
      accountType: claims.accountType,
      accountId: claims.accountId,
      reason: "logout",
    });

    if (isAccountType(claims.accountType)) {
      clearRefreshCookie(res, claims.accountType);
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "You have been logged out.",
    });
  } catch (error) {
    if (
      error instanceof JsonWebTokenError ||
      error instanceof AppError
    ) {
      clearAllRefreshCookies(res);
      next(unauthorized());
      return;
    }

    next(error);
  }
};

/**
 * POST /logout-all
 *
 * Revokes all sessions belonging to the authenticated account.
 * It does not revoke sessions belonging to other account types.
 */
export const logoutAllSessionsController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const claims = verifyAccessToken(getBearerToken(req));

    const revokedCount =
      await sessionService.revokeAllAccountSessions({
        accountType: claims.accountType,
        accountId: claims.accountId,
        reason: "logout_all",
      });

    if (isAccountType(claims.accountType)) {
      clearRefreshCookie(res, claims.accountType);
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        revokedSessions: revokedCount,
      },
    });
  } catch (error) {
    if (
      error instanceof JsonWebTokenError ||
      error instanceof AppError
    ) {
      clearAllRefreshCookies(res);
      next(unauthorized());
      return;
    }

    next(error);
  }
};
