
import type { RequestHandler } from "express";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { appConfig } from "../../../config/app.config.js";

const REQUIRED_HEADER = "x-hrms-request";
const REQUIRED_HEADER_VALUE = "1";

/**
 * Protects authentication endpoints that use refresh cookies.
 *
 * A request must:
 * 1. Include an Origin header.
 * 2. Match an explicitly configured frontend origin.
 * 3. Include the required custom request header.
 *
 * This prevents ordinary cross-site browser requests from invoking
 * cookie-based authentication operations.
 */
export const requireTrustedCookieRequest: RequestHandler = (
  req,
  _res,
  next,
) => {
  const origin = req.get("origin");
  const requestHeader = req.get(REQUIRED_HEADER);

  const trustedOrigin =
    typeof origin === "string" &&
    appConfig.corsOrigins.includes(origin);

  const validRequestHeader =
    requestHeader === REQUIRED_HEADER_VALUE;

  if (!trustedOrigin || !validRequestHeader) {
    next(
      new AppError(
        ERROR_MESSAGES.CSRF_VALIDATION_FAILED,
        HTTP_STATUS.FORBIDDEN,
        ERROR_CODES.CSRF_VALIDATION_FAILED,
      ),
    );
    return;
  }

  next();
};
