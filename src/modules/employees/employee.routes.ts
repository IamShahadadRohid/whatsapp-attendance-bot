import { Router, type RequestHandler } from "express";

import { validateBody } from "../../common/middleware/validate.middleware.js";

import { adminResetEmployeePasswordSchema } from "../auth/auth.schema.js";

import {
  requireIdentityAuth,
  requireOrganizationIdentity,
} from "../identity/authentication/identity-auth.middleware.js";

import {
  requireOrganizationScope,
  requireOrganizationPermission,
} from "../identity/authorization/identity-authorization.middleware.js";

import {
  createEmployeeController,
  deactivateEmployeeController,
  getEmployeeController,
  listEmployeesController,
  resetEmployeePasswordController,
  updateEmployeeController,
} from "./employee.controller.js";

import {
  createEmployeeSchema,
  employeeIdSchema,
  updateEmployeeSchema,
} from "./employee.schema.js";

const employeeRouter = Router({
  mergeParams: true,
});

const validateOrganizationId: RequestHandler = (req, _res, next) => {
  const result = employeeIdSchema.safeParse(req.params.organizationId);

  if (!result.success) {
    next(result.error);
    return;
  }

  next();
};

const validateEmployeeId: RequestHandler = (req, _res, next) => {
  const result = employeeIdSchema.safeParse(req.params.id);

  if (!result.success) {
    next(result.error);
    return;
  }

  next();
};

// Authenticate and enforce the organization from the verified identity.
employeeRouter.use(
  requireIdentityAuth,
  requireOrganizationIdentity,
  validateOrganizationId,
  requireOrganizationScope,
);

// Create employee.
employeeRouter.post(
  "/",
  requireOrganizationPermission("employees.create"),
  validateBody(createEmployeeSchema),
  createEmployeeController,
);

// List employees.
employeeRouter.get(
  "/",
  requireOrganizationPermission("employees.view"),
  listEmployeesController,
);

// Get employee details.
employeeRouter.get(
  "/:id",
  requireOrganizationPermission("employees.view"),
  validateEmployeeId,
  getEmployeeController,
);

// Update employee.
employeeRouter.patch(
  "/:id",
  requireOrganizationPermission("employees.update"),
  validateEmployeeId,
  validateBody(updateEmployeeSchema),
  updateEmployeeController,
);

// Reset employee password.
employeeRouter.post(
  "/:id/reset-password",
  requireOrganizationPermission("employees.update"),
  validateEmployeeId,
  validateBody(adminResetEmployeePasswordSchema),
  resetEmployeePasswordController,
);

// Deactivate employee.
employeeRouter.patch(
  "/:id/deactivate",
  requireOrganizationPermission("employees.deactivate"),
  validateEmployeeId,
  deactivateEmployeeController,
);

export { employeeRouter };