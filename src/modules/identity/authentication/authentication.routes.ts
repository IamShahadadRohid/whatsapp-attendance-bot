
import { Router } from "express";
import rateLimit from "express-rate-limit";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";
import { validateBody } from "../../../common/middleware/validate.middleware.js";

import {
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

const router = Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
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

router.post(
  "/platform/login",
  loginRateLimiter,
  validateBody(platformLoginSchema),
  platformLoginController,
);

router.post(
  "/organization/login",
  loginRateLimiter,
  validateBody(organizationLoginSchema),
  organizationLoginController,
);

router.post(
  "/employee/login",
  loginRateLimiter,
  validateBody(employeeLoginSchema),
  employeeLoginController,
);

// Rotate the refresh token and issue a new access token.
router.post(
  "/refresh",
  refreshSessionController,
);

// Revoke the current session.
router.post(
  "/logout",
  logoutSessionController,
);

// Revoke every session belonging to the authenticated account.
router.post(
  "/logout-all",
  logoutAllSessionsController,
);

export { router as identityAuthenticationRouter };
