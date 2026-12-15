
import type { Request, RequestHandler } from "express";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import type {
  OrganizationPermission,
} from "../../../constants/organization-permissions.js";

import {
  OrganizationRoleModel,
} from "../roles/organization-role.model.js";

import type {
  IdentityContext,
} from "../authentication/identity-auth.middleware.js";

import {
  canOrganizationRole,
  isPlatformRole,
} from "./authorization.service.js";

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
 * Reads identifiers supplied by the client.
 *
 * String arrays are supported because query parameters can be
 * repeated. Objects, numbers, and malformed arrays are rejected.
 */
function readSuppliedIdentifiers(
  values: unknown[],
): {
  identifiers: string[];
  invalid: boolean;
} {
  const identifiers: string[] = [];

  for (const value of values) {
    if (value === undefined || value === null) {
      continue;
    }

    if (typeof value === "string") {
      identifiers.push(value);
      continue;
    }

    if (
      Array.isArray(value) &&
      value.every(
        (item): item is string => typeof item === "string",
      )
    ) {
      identifiers.push(...value);
      continue;
    }

    return {
      identifiers,
      invalid: true,
    };
  }

  return {
    identifiers,
    invalid: false,
  };
}

/**
 * Enforces the organization context established by the
 * authenticated identity.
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

    const body =
      typeof req.body === "object" && req.body !== null
        ? (req.body as Record<string, unknown>)
        : {};

    const supplied = readSuppliedIdentifiers([
      req.params.organizationId,
      req.query.organizationId,
      body.organizationId,
    ]);

    if (
      supplied.invalid ||
      supplied.identifiers.some(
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

      if (
        !canOrganizationRole(
          role.key,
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
 * Restricts Employee Accounts to their own Employee Profile.
 *
 * Controllers must still scope employee-owned database queries
 * using identity.employeeProfileId and identity.organizationId.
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

    const supplied = readSuppliedIdentifiers([
      req.params.employeeId,
      req.params.employeeProfileId,
      req.query.employeeId,
      req.query.employeeProfileId,
      body.employeeId,
      body.employeeProfileId,
    ]);

    if (
      supplied.invalid ||
      supplied.identifiers.some(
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
};

/**
 * Platform role checks are separate from Organization roles.
 * Platform Accounts do not inherit Organization permissions.
 */
export function requirePlatformRole(
  ...allowedRoles: Array<"owner" | "admin" | "support">
): RequestHandler {
  return (req, _res, next) => {
    try {
      const identity = getIdentity(req);

      if (
        identity.accountType !== "platform" ||
        !isPlatformRole(identity.role) ||
        !allowedRoles.includes(identity.role)
      ) {
        throw denied();
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
