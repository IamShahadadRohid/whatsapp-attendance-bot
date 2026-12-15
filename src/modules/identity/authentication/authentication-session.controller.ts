
import type {
  Request,
  RequestHandler,
  Response,
} from "express";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { EmployeeAccountModel } from "../accounts/employee-account.model.js";
import { OrganizationAccountModel } from "../accounts/organization-account.model.js";
import { PlatformAccountModel } from "../accounts/platform-account.model.js";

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

import { JsonWebTokenError } from "jsonwebtoken";

const REFRESH_COOKIE_NAMES = {
  platform: "hrms_platform_refresh",
  organization: "hrms_organization_refresh",
  employee: "hrms_employee_refresh",
} as const;

const REFRESH_COOKIE_PATH = "/api/v1/identity/auth";

type AccountType = keyof typeof REFRESH_COOKIE_NAMES;

interface ParsedCookie {
  name: string;
  value: string;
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

function getRefreshCookie(
  req: Request,
): { accountType: AccountType; token: string } {
  const cookies = parseCookies(req);

  const matches = cookies.filter((cookie) =>
    Object.values(REFRESH_COOKIE_NAMES).includes(
      cookie.name as (typeof REFRESH_COOKIE_NAMES)[AccountType],
    ),
  );

  // A browser should have only one active identity refresh cookie.
  // Multiple identity cookies are treated as an ambiguous request.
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

  const parts = [
    `${REFRESH_COOKIE_NAMES[accountType]}=${token}`,
    "HttpOnly",
    `Path=${REFRESH_COOKIE_PATH}`,
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];

  if (process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }

  res.append("Set-Cookie", parts.join("; "));
}

function clearRefreshCookie(
  res: Response,
  accountType: AccountType,
): void {
  const parts = [
    `${REFRESH_COOKIE_NAMES[accountType]}=`,
    "HttpOnly",
    `Path=${REFRESH_COOKIE_PATH}`,
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];

  if (process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }

  res.append("Set-Cookie", parts.join("; "));
}

function clearAllRefreshCookies(res: Response): void {
  for (const accountType of Object.keys(
    REFRESH_COOKIE_NAMES,
  ) as AccountType[]) {
    clearRefreshCookie(res, accountType);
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

async function validateRotatedAccount(
  accountType: AccountType,
  accountId: string,
  organizationId?: string,
) {
  if (accountType === "platform") {
    const account = await PlatformAccountModel.findOne({
      _id: accountId,
      status: "active",
    }).select("_id fullName role");

    if (!account) {
      return null;
    }

    return {
      accountType: "platform" as const,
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

    return {
      accountType: "organization" as const,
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
    accountType: "employee" as const,
    accountId: account._id.toString(),
    organizationId,
    employeeProfileId: employee._id.toString(),
    fullName: employee.fullName,
    mustChangePassword: account.mustChangePassword,
  };
}

export const refreshSessionController: RequestHandler = async (
  req,
  res,
  next,
) => {
  let cookieAccountType: AccountType | undefined;
  let rotatedSessionId: string | undefined;
  let rotatedAccountType: AccountType | undefined;
  let rotatedAccountId: string | undefined;

  try {
    const cookie = getRefreshCookie(req);

    cookieAccountType = cookie.accountType;

    const rotated =
      await refreshTokenService.rotateRefreshToken(cookie.token);

    rotatedSessionId = rotated.sessionId.toString();
    rotatedAccountType = rotated.accountType;
    rotatedAccountId = rotated.accountId.toString();

    // The cookie name must match the account type stored in the
    // server-side session. Never trust the cookie name as identity.
    if (rotated.accountType !== cookie.accountType) {
      await sessionService.revokeSession({
        sessionId: rotated.sessionId,
        accountType: rotated.accountType,
        accountId: rotated.accountId,
        reason: "security_action",
      });

      clearAllRefreshCookies(res);
      throw unauthorized();
    }

    const organizationId =
      rotated.organizationId?.toString();

    const account = await validateRotatedAccount(
      rotated.accountType,
      rotated.accountId.toString(),
      organizationId,
    );

    if (!account) {
      await sessionService.revokeSession({
        sessionId: rotated.sessionId,
        accountType: rotated.accountType,
        accountId: rotated.accountId,
        reason: "access_removed",
      });

      clearRefreshCookie(res, cookie.accountType);
      throw unauthorized();
    }

    const accessToken =
      rotated.accountType === "platform"
        ? issueAccessToken({
            accountType: "platform",
            accountId: rotated.accountId.toString(),
            sessionId: rotated.sessionId.toString(),
          })
        : issueAccessToken({
            accountType: rotated.accountType,
            accountId: rotated.accountId.toString(),
            sessionId: rotated.sessionId.toString(),
            organizationId: organizationId!,
          });

    appendRefreshCookie(
      res,
      rotated.accountType,
      rotated.refreshToken,
      rotated.expiresAt,
    );

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        accessToken,
        tokenType: "Bearer",
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        sessionId: rotated.sessionId.toString(),
        expiresAt: rotated.expiresAt,
        account,
      },
    });

    if (
  rotatedSessionId &&
  rotatedAccountType &&
  rotatedAccountId
) {
  try {
    await sessionService.revokeSession({
      sessionId: rotatedSessionId,
      accountType: rotatedAccountType,
      accountId: rotatedAccountId,
      reason: "security_action",
    });
  } catch (revokeError) {
    clearAllRefreshCookies(res);
    next(revokeError);
    return;
  }

  clearAllRefreshCookies(res);
}
  } catch (error) {
    if (
      error instanceof InvalidSessionError ||
      error instanceof RefreshTokenReuseError
    ) {
      if (cookieAccountType) {
        clearRefreshCookie(res, cookieAccountType);
      }

      next(unauthorized());
      return;
    }

    next(error);
  }
};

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

    if (claims.accountType in REFRESH_COOKIE_NAMES) {
      clearRefreshCookie(res, claims.accountType);
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "You have been logged out.",
    });
} catch (error) {
  clearAllRefreshCookies(res);

  if (error instanceof JsonWebTokenError) {
    next(unauthorized());
    return;
  }

  next(error);
}
};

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

    clearAllRefreshCookies(res);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        revokedSessions: revokedCount,
      },
    });
} catch (error) {
  clearAllRefreshCookies(res);

  if (error instanceof JsonWebTokenError) {
    next(unauthorized());
    return;
  }

  next(error);
}
};
