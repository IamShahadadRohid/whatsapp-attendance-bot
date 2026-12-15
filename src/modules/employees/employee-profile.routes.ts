import { Router } from "express";

import {
  requireIdentityAuth,
  requireEmployeeIdentity,
  requireEmployeePasswordChangeComplete,
} from "../identity/authentication/identity-auth.middleware.js";

import {
  requireEmployeeSelfAccess,
} from "../identity/authorization/identity-authorization.middleware.js";

import { validateBody } from "../../common/middleware/validate.middleware.js";

import { employeeProfileUpdateSchema } from "./employee.schema.js";
import { employeeProfilePhotoUpload } from "./employee-profile-photo.upload.js";

import {
  removeEmployeeProfilePhotoController,
  updateEmployeeProfileController,
  uploadEmployeeProfilePhotoController,
} from "./employee-profile.controller.js";

const employeeProfileRouter = Router();

// Authenticate using the new Employee Account identity.
employeeProfileRouter.use(
  requireIdentityAuth,
  requireEmployeeIdentity,
  requireEmployeePasswordChangeComplete,
  requireEmployeeSelfAccess,
);

// Update own profile details.
employeeProfileRouter.patch(
  "/",
  validateBody(employeeProfileUpdateSchema),
  updateEmployeeProfileController,
);

// Upload or replace own profile photo.
employeeProfileRouter.post(
  "/photo",
  employeeProfilePhotoUpload,
  uploadEmployeeProfilePhotoController,
);

// Remove own profile photo.
employeeProfileRouter.delete(
  "/photo",
  removeEmployeeProfilePhotoController,
);

export { employeeProfileRouter };