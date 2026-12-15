
import type { Request, RequestHandler } from "express";
import {
  JsonWebTokenError,
  TokenExpiredError,
} from "jsonwebtoken";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { PlatformAccountModel } from "../accounts/platform-account.model.js";
import { OrganizationAccountModel } from "../accounts/organization-account.model.js";
import { EmployeeAccountModel } from "../accounts/employee-account.model.js";

import { EmployeeModel } from "../../employees/employee.model.js";
import { PlatformOrganizationModel } from "../../platform/organizations/platform-organization.model.js";

import { SessionModel } from "../sessions/session.model.js";

import {
  verifyAccessToken,
  type AccessTokenAccountType,
} from "./access-token.service.js";

type IdentityContext =
  | {
      accountType: "platform";
      accountId: string;
      sessionId: string;
      role: string;
    }
  | {
      accountType: "organization";
      accountId: string;
      sessionId: string;
      organizationId: string;
      roleId: string;
    }
  | {
      accountType: "employee";
      accountId: string;
      sessionId: string;
      organizationId: string;
      employeeProfileId: string;
      mustChangePassword: boolean;
    };

type IdentityRequest = Request & {
  identity?: IdentityContext;
};

function unauthenticated(): AppError {
  return new AppError(
    ERROR_MESSAGES.UNAUTHENTICATED,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.UNAUTHENTICATED,
  );
}

function invalidToken(): AppError {
  return new AppError(
    ERROR_MESSAGES.INVALID_TOKEN,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.INVALID_TOKEN,
  );
}

function tokenExpired(): AppError {
  return new AppError(
    ERROR_MESSAGES.TOKEN_EXPIRED,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.TOKEN_EXPIRED,
  );
}

function permissionDenied(): AppError {
  return new AppError(
    ERROR_MESSAGES.PERMISSION_DENIED,
    HTTP_STATUS.FORBIDDEN,
    ERROR_CODES.PERMISSION_DENIED,
  );
}

function getBearerToken(authorization?: string): string {
  if (!authorization?.startsWith("Bearer ")) {
    throw unauthenticated();
  }

  const token = authorization.slice("Bearer ".length).trim();

  if (!token) {
    throw unauthenticated();
  }

  return token;
}

async function loadIdentity(
  accountType: AccessTokenAccountType,
  accountId: string,
  sessionId: string,
  organizationId?: string,
): Promise<IdentityContext | null> {
  const now = new Date();

  // The token is valid only while its exact server-side session
  // remains active and unexpired.
  const sessionFilter = {
    _id: sessionId,
    accountType,
    accountId,
    revokedAt: { $exists: false },
    expiresAt: { $gt: now },
    ...(organizationId ? { organizationId } : {}),
  };

  const activeSession = await SessionModel.exists(sessionFilter);

  if (!activeSession) {
    return null;
  }

  if (accountType === "platform") {
    const account = await PlatformAccountModel.findOne({
      _id: accountId,
      status: "active",
    })
      .select("_id role")
      .lean();

    if (!account) {
      return null;
    }

    return {
      accountType: "platform",
      accountId: account._id.toString(),
      sessionId,
      role: account.role,
    };
  }

  if (!organizationId) {
    return null;
  }

  const organizationIsActive = await PlatformOrganizationModel.exists({
    _id: organizationId,
    status: "active",
  });

  if (!organizationIsActive) {
    return null;
  }

  if (accountType === "organization") {
    const account = await OrganizationAccountModel.findOne({
      _id: accountId,
      organizationId,
      status: "active",
    })
      .select("_id roleId")
      .lean();

    if (!account) {
      return null;
    }

    return {
      accountType: "organization",
      accountId: account._id.toString(),
      sessionId,
      organizationId,
      roleId: account.roleId.toString(),
    };
  }

  const account = await EmployeeAccountModel.findOne({
    _id: accountId,
    organizationId,
    status: "active",
  })
    .select("_id employeeProfileId mustChangePassword")
    .lean();

  if (!account) {
    return null;
  }

  const employee = await EmployeeModel.findOne({
    _id: account.employeeProfileId,
    organizationId,
    isActive: true,
  })
    .select("_id")
    .lean();

  if (!employee) {
    return null;
  }

  return {
    accountType: "employee",
    accountId: account._id.toString(),
    sessionId,
    organizationId,
    employeeProfileId: employee._id.toString(),
    mustChangePassword: account.mustChangePassword,
  };
}

/**
 * Verifies:
 * - Bearer access token signature and claims.
 * - Active server-side session.
 * - Current account status.
 * - Current organization status.
 * - Active employee profile for employee accounts.
 *
 * Must run before protected identity routes.
 */
export const requireIdentityAuth: RequestHandler = async (
  req,
  _res,
  next,
) => {
  try {
    const token = getBearerToken(req.headers.authorization);
    const claims = verifyAccessToken(token);

    const identity = await loadIdentity(
      claims.accountType,
      claims.accountId,
      claims.sessionId,
      claims.organizationId,
    );

    if (!identity) {
      throw unauthenticated();
    }

    (req as IdentityRequest).identity = identity;

    next();
  } catch (error) {
    if (error instanceof TokenExpiredError) {
      next(tokenExpired());
      return;
    }

    if (error instanceof JsonWebTokenError) {
      next(invalidToken());
      return;
    }

    next(error);
  }
};

/**
 * Restricts a route to one or more authenticated account types.
 * Use after requireIdentityAuth.
 */
export function requireIdentityAccountType(
  ...allowedTypes: AccessTokenAccountType[]
): RequestHandler {
  return (req, _res, next) => {
    const identity = (req as IdentityRequest).identity;

    if (!identity) {
      next(unauthenticated());
      return;
    }

    if (!allowedTypes.includes(identity.accountType)) {
      next(permissionDenied());
      return;
    }

    next();
  };
}

export const requirePlatformIdentity =
  requireIdentityAccountType("platform");

export const requireOrganizationIdentity =
  requireIdentityAccountType("organization");

export const requireEmployeeIdentity =
  requireIdentityAccountType("employee");

/**
 * Employee accounts with a temporary password must change it
 * before using normal employee self-service routes.
 */
export const requireEmployeePasswordChangeComplete: RequestHandler = (
  req,
  _res,
  next,
) => {
  const identity = (req as IdentityRequest).identity;

  if (!identity || identity.accountType !== "employee") {
    next(unauthenticated());
    return;
  }

  if (identity.mustChangePassword) {
    next(
      new AppError(
        "You must change your password before accessing this resource.",
        HTTP_STATUS.FORBIDDEN,
        ERROR_CODES.EMPLOYEE_PASSWORD_CHANGE_REQUIRED,
      ),
    );
    return;
  }

  next();
};
