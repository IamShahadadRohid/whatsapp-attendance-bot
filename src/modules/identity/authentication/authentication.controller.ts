
import type {
  Request,
  RequestHandler,
  Response,
  NextFunction,
} from "express";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { env } from "../../../config/env.js";
import { API_PREFIX } from "../../../constants/api.constants.js";

import {
  AuthenticationError,
  AuthenticationService,
  type AuthenticationResult,
} from "./authentication.service.js";

import { ACCESS_TOKEN_TTL_SECONDS } from "./access-token.service.js";

import type {
  EmployeeLoginRequest,
  OrganizationLoginRequest,
  PlatformLoginRequest,
} from "./authentication.schema.js";

const authenticationService = new AuthenticationService();

const REFRESH_COOKIE_NAMES = {
  platform: "hrms_platform_refresh",
  organization: "hrms_organization_refresh",
  employee: "hrms_employee_refresh",
} as const;

const REFRESH_COOKIE_PATH = `${API_PREFIX}/identity/auth`;

function setRefreshCookie(
  res: Response,
  result: AuthenticationResult,
): void {
  const cookieName =
    REFRESH_COOKIE_NAMES[result.account.accountType];

  const maxAgeSeconds = Math.max(
    0,
    Math.floor(
      (result.expiresAt.getTime() - Date.now()) / 1000,
    ),
  );

  const cookieParts = [
    `${cookieName}=${result.refreshToken}`,
    "HttpOnly",
    `Path=${REFRESH_COOKIE_PATH}`,
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${result.expiresAt.toUTCString()}`,
  ];

  if (env.NODE_ENV === "production") {
    cookieParts.push("Secure");
  }

  res.append("Set-Cookie", cookieParts.join("; "));
}

function getRequestMetadata(req: Request) {
  const userAgent = req.get("user-agent");

  return {
    ...(userAgent ? { userAgent } : {}),
    ...(req.ip ? { ipAddress: req.ip } : {}),
  };
}

function sendLoginResponse(
  res: Response,
  result: AuthenticationResult,
): void {
  setRefreshCookie(res, result);

  res.status(HTTP_STATUS.OK).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      sessionId: result.sessionId,
      expiresAt: result.expiresAt,
      account: result.account,
      tokenType: "Bearer",
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    },
  });
}

function handleAuthenticationError(
  error: unknown,
  next: NextFunction,
): void {
  if (error instanceof AuthenticationError) {
    next(
      new AppError(
        ERROR_MESSAGES.INVALID_CREDENTIALS,
        HTTP_STATUS.UNAUTHORIZED,
        ERROR_CODES.INVALID_CREDENTIALS,
      ),
    );
    return;
  }

  next(error);
}

export const platformLoginController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const input = req.body as PlatformLoginRequest;

    const result = await authenticationService.loginPlatform({
      ...input,
      metadata: getRequestMetadata(req),
    });

    sendLoginResponse(res, result);
  } catch (error) {
    handleAuthenticationError(error, next);
  }
};

export const organizationLoginController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const input = req.body as OrganizationLoginRequest;

    const result = await authenticationService.loginOrganization({
      ...input,
      metadata: getRequestMetadata(req),
    });

    sendLoginResponse(res, result);
  } catch (error) {
    handleAuthenticationError(error, next);
  }
};

export const employeeLoginController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const input = req.body as EmployeeLoginRequest;

    const result = await authenticationService.loginEmployee({
      ...input,
      metadata: getRequestMetadata(req),
    });

    sendLoginResponse(res, result);
  } catch (error) {
    handleAuthenticationError(error, next);
  }
};
