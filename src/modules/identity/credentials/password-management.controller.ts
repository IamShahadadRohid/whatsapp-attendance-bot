
import type { RequestHandler } from "express";

import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { getIdentityContext } from "../authentication/identity-auth.middleware.js";

import {
  passwordManagementService,
} from "./password-management.service.js";

import type {
  ChangePasswordRequest,
} from "../authentication/authentication.schema.js";

export const changeOwnPasswordController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const identity = getIdentityContext(req);
    const input = req.body as ChangePasswordRequest;

    const result =
      await passwordManagementService.changeOwnPassword(
        identity,
        input,
      );

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        message:
          "Password changed successfully. Please log in again.",
        sessionsRevoked: result.sessionsRevoked,
        requiresLogin: true,
      },
    });
  } catch (error) {
    next(error);
  }
};
