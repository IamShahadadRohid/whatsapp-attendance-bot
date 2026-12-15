
import { Router } from "express";
import rateLimit from "express-rate-limit";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";
import { validateBody } from "../../../common/middleware/validate.middleware.js";

import {
  changePasswordSchema,
  employeeLoginSchema,
  organizationLoginSchema,
  platformLoginSchema,
} from "./authentication.schema.js";

import {
  employeeLoginController,
  organizationLoginController,
  platformLoginController,
} from "./authentication.controller.js";

import {
  logoutAllSessionsController,
  logoutSessionController,
  refreshSessionController,
} from "./authentication-session.controller.js";

import {
  changeOwnPasswordController,
} from "../credentials/password-management.controller.js";

import {
  requireTrustedCookieRequest,
} from "./cookie-request.middleware.js";

import {
  requireIdentityAuth,
} from "./identity-auth.middleware.js";

const router = Router();

function createRateLimiter(
  limit: number,
  windowMs = 15 * 60 * 1000,
) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new AppError(
          ERROR_MESSAGES.RATE_LIMIT_EXCEEDED,
          HTTP_STATUS.TOO_MANY_REQUESTS,
          ERROR_CODES.RATE_LIMIT_EXCEEDED,
        ),
      );
    },
  });
}

const loginRateLimiter = createRateLimiter(10);
const refreshRateLimiter = createRateLimiter(30);
const passwordChangeRateLimiter = createRateLimiter(5);

// Platform login.
router.post(
  "/platform/login",
  requireTrustedCookieRequest,
  loginRateLimiter,
  validateBody(platformLoginSchema),
  platformLoginController,
);

// Organization login.
router.post(
  "/organization/login",
  requireTrustedCookieRequest,
  loginRateLimiter,
  validateBody(organizationLoginSchema),
  organizationLoginController,
);

// Employee login.
router.post(
  "/employee/login",
  requireTrustedCookieRequest,
  loginRateLimiter,
  validateBody(employeeLoginSchema),
  employeeLoginController,
);

// Refresh token rotation.
router.post(
  "/refresh",
  requireTrustedCookieRequest,
  refreshRateLimiter,
  refreshSessionController,
);

// Change the authenticated account's password.
// This endpoint deliberately does not require the employee's
// forced-password-change flag to be cleared first.
router.post(
  "/password/change",
  requireTrustedCookieRequest,
  requireIdentityAuth,
  passwordChangeRateLimiter,
  validateBody(changePasswordSchema),
  changeOwnPasswordController,
);

// Revoke the current session.
router.post(
  "/logout",
  requireTrustedCookieRequest,
  requireIdentityAuth,
  logoutSessionController,
);

// Revoke every session belonging to the authenticated account.
router.post(
  "/logout-all",
  requireTrustedCookieRequest,
  requireIdentityAuth,
  logoutAllSessionsController,
);

export { router as identityAuthenticationRouter };
