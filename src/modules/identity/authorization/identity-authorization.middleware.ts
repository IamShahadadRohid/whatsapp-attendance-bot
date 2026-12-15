
import type { Request, RequestHandler } from "express";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import {
  hasOrganizationPermission,
  type OrganizationPermission,
  type OrganizationRoleKey,
} from "../../../constants/organization-permissions.js";

import {
  OrganizationRoleModel,
} from "../roles/organization-role.model.js";
import { IdentityContext } from "../authentication/identity-auth.middleware.js";


type IdentityRequest = Request & {
  identity?: IdentityContext;
};

function denied(): AppError {
  return new AppError(
    ERROR_MESSAGES.PERMISSION_DENIED,
    HTTP_STATUS.FORBIDDEN,
    ERROR_CODES.PERMISSION_DENIED,
  );
}

function unauthenticated(): AppError {
  return new AppError(
    ERROR_MESSAGES.UNAUTHENTICATED,
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.UNAUTHENTICATED,
  );
}

function getIdentity(req: Request): IdentityContext {
  const identity = (req as IdentityRequest).identity;

  if (!identity) {
    throw unauthenticated();
  }

  return identity;
}

/**
 * Ensures a route is accessed only within the organization
 * established by the authenticated identity.
 *
 * Controllers must use identity.organizationId for database
 * filters, never a client-provided organization ID.
 */
export const requireOrganizationScope: RequestHandler = (
  req,
  _res,
  next,
) => {
  try {
    const identity = getIdentity(req);

    if (
      identity.accountType !== "organization" &&
      identity.accountType !== "employee"
    ) {
      throw denied();
    }

    const suppliedIds = [
      req.params.organizationId,
      req.query.organizationId,
      typeof req.body === "object" && req.body !== null
        ? (req.body as Record<string, unknown>).organizationId
        : undefined,
    ].filter(
      (value): value is string =>
        typeof value === "string",
    );

    if (
      suppliedIds.some(
        (organizationId) =>
          organizationId !== identity.organizationId,
      )
    ) {
      throw denied();
    }

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Checks the current Organization Account's role record
 * and its fixed permission set.
 *
 * The role must belong to the same organization as the account.
 */
export function requireOrganizationPermission(
  permission: OrganizationPermission,
): RequestHandler {
  return async (req, _res, next) => {
    try {
      const identity = getIdentity(req);

      if (identity.accountType !== "organization") {
        throw denied();
      }

      const role = await OrganizationRoleModel.findOne({
        _id: identity.roleId,
        organizationId: identity.organizationId,
      })
        .select("_id key")
        .lean();

      if (!role) {
        throw denied();
      }

      const roleKey = role.key as OrganizationRoleKey;

      if (
        !hasOrganizationPermission(
          roleKey,
          permission,
        )
      ) {
        throw denied();
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Restricts employee accounts to their own employee profile
 * when a route supplies an employee identifier.
 *
 * Controllers must still scope every employee-owned database
 * query using identity.employeeProfileId.
 */
export const requireEmployeeSelfAccess: RequestHandler = (
  req,
  _res,
  next,
) => {
  try {
    const identity = getIdentity(req);

    if (identity.accountType !== "employee") {
      throw denied();
    }

    const body =
      typeof req.body === "object" && req.body !== null
        ? (req.body as Record<string, unknown>)
        : {};

    const suppliedEmployeeIds = [
      req.params.employeeId,
      req.params.employeeProfileId,
      req.query.employeeId,
      req.query.employeeProfileId,
      body.employeeId,
      body.employeeProfileId,
    ].filter(
      (value): value is string =>
        typeof value === "string",
    );

    if (
      suppliedEmployeeIds.some(
        (employeeId) =>
          employeeId !== identity.employeeProfileId,
      )
    ) {
      throw denied();
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Platform roles are checked separately from organization roles.
 * This does not grant platform accounts access to organization data.
 */
export function requirePlatformRole(
  ...allowedRoles: Array<"owner" | "admin" | "support">
): RequestHandler {
  return (req, _res, next) => {
    try {
      const identity = getIdentity(req);

      if (
        identity.accountType !== "platform" ||
        !allowedRoles.includes(
          identity.role as "owner" | "admin" | "support",
        )
      ) {
        throw denied();
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
