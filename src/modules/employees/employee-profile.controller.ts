import type { RequestHandler } from "express";

import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../common/errors/error-status.js";

import {
  getIdentityContext,
} from "../identity/authentication/identity-auth.middleware.js";

import {
  removeEmployeeProfilePhoto,
  updateEmployeeProfile,
  uploadEmployeeProfilePhoto,
} from "./employee-profile.service.js";

function getEmployeeProfileId(req: Parameters<RequestHandler>[0]): string {
  const identity = getIdentityContext(req);

  if (identity.accountType !== "employee") {
    throw new AppError(
      ERROR_MESSAGES.UNAUTHENTICATED,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHENTICATED,
    );
  }

  return identity.employeeProfileId;
}

export const updateEmployeeProfileController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const employee = await updateEmployeeProfile(
      getEmployeeProfileId(req),
      req.body,
    );

    res.status(HTTP_STATUS.OK).json({
      message: "Profile updated successfully.",
      data: { employee },
    });
  } catch (error) {
    next(error);
  }
};

export const uploadEmployeeProfilePhotoController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const employeeProfileId = getEmployeeProfileId(req);

    if (!req.file) {
      throw new AppError(
        "Please select a profile photo to upload.",
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    const profilePhoto = await uploadEmployeeProfilePhoto(
      employeeProfileId,
      req.file.buffer,
    );

    res.status(HTTP_STATUS.OK).json({
      message: "Profile photo updated successfully.",
      data: {
        profilePhoto,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const removeEmployeeProfilePhotoController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const result = await removeEmployeeProfilePhoto(
      getEmployeeProfileId(req),
    );

    res.status(HTTP_STATUS.OK).json({
      message: "Profile photo removed successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};