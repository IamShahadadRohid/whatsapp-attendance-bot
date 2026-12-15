
import { hashPassword } from "../../common/security/password.js";
import mongoose from "mongoose";

import { EmployeeModel } from "./employee.model.js";
import { AdminModel } from "../auth/admin.model.js";

import {
  hasOrganizationPermission,
  type OrganizationPermission,
} from "../../constants/permissions.js";

import type {
  CreateEmployeeInput,
  UpdateEmployeeInput,
} from "./employee.types.js";

import { PlatformOrganizationModel } from "../platform/organizations/platform-organization.model.js";

import { OrganizationMembershipModel } from "../organizations/members/organization-membership.model.js";

import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../common/errors/error-status.js";

function createEmployeeError(
  message: string,
  status: number,
  code: string,
): AppError {
  return new AppError(message, status, code);
}

function getDuplicateEmployeeError(error: unknown): AppError | null {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    error.code !== 11000
  ) {
    return null;
  }

  const keyPattern =
    "keyPattern" in error &&
    typeof error.keyPattern === "object" &&
    error.keyPattern !== null
      ? error.keyPattern
      : {};

  const keyValue =
    "keyValue" in error &&
    typeof error.keyValue === "object" &&
    error.keyValue !== null
      ? error.keyValue
      : {};

  if ("employeeCode" in keyPattern || "employeeCode" in keyValue) {
    return createEmployeeError(
      ERROR_MESSAGES.DUPLICATE_RESOURCE,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.DUPLICATE_RESOURCE,
    );
  }

  if ("phoneNumber" in keyPattern || "phoneNumber" in keyValue) {
    return createEmployeeError(
      ERROR_MESSAGES.DUPLICATE_RESOURCE,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.DUPLICATE_RESOURCE,
    );
  }

  if ("officialEmail" in keyPattern || "officialEmail" in keyValue) {
    return createEmployeeError(
      ERROR_MESSAGES.DUPLICATE_RESOURCE,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.DUPLICATE_RESOURCE,
    );
  }

  return null;
}

function handleDuplicateEmployeeError(error: unknown): never {
  const duplicateError = getDuplicateEmployeeError(error);

  if (duplicateError) {
    throw duplicateError;
  }

  throw error;
}

/**
 * Confirms that:
 * - The organization exists.
 * - The organization is active.
 * - The authenticated admin account is active.
 * - The admin has an active membership in the organization.
 * - The membership has the required permission.
 */
async function assertOrganizationPermission(
  organizationId: string,
  adminId: string,
  requiredPermission: OrganizationPermission,
  session?: mongoose.ClientSession,
): Promise<void> {
  const [organization, admin, membership] = await Promise.all([
    PlatformOrganizationModel.findById(organizationId)
      .select("status")
      .session(session ?? null)
      .lean(),

    AdminModel.findById(adminId)
      .select("_id isActive")
      .session(session ?? null)
      .lean(),

    OrganizationMembershipModel.findOne({
      organizationId,
      memberType: "admin",
      memberId: adminId,
      status: "active",
    })
      .select("role permissions")
      .session(session ?? null)
      .lean(),
  ]);

  if (!organization) {
    throw createEmployeeError(
      ERROR_MESSAGES.ORGANIZATION_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.ORGANIZATION_NOT_FOUND,
    );
  }

  if (organization.status !== "active") {
    throw createEmployeeError(
      ERROR_MESSAGES.ORGANIZATION_SUSPENDED,
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.ORGANIZATION_SUSPENDED,
    );
  }

  if (!admin || !admin.isActive) {
    throw createEmployeeError(
      ERROR_MESSAGES.UNAUTHENTICATED,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHENTICATED,
    );
  }

  if (
    !membership ||
    !hasOrganizationPermission(
      membership.role,
      membership.permissions,
      requiredPermission,
    )
  ) {
    throw createEmployeeError(
      ERROR_MESSAGES.PERMISSION_DENIED,
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.PERMISSION_DENIED,
    );
  }
}

export async function createEmployee(
  organizationId: string,
  adminId: string,
  input: CreateEmployeeInput,
) {
  try {
    if (input.employmentType === "remote" && !input.homeLocation) {
      throw createEmployeeError(
        "Home location is required for remote employees.",
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    if (input.employmentType === "office" && input.homeLocation) {
      throw createEmployeeError(
        "Office employees must not have a home location.",
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    const session = await mongoose.startSession();

    let safeEmployee: Record<string, unknown> | undefined;

    try {
      await session.withTransaction(async () => {
        await assertOrganizationPermission(
          organizationId,
          adminId,
          "employees.create",
          session,
        );

        const existingEmployee = await EmployeeModel.findOne({
          organizationId,
          employeeCode: input.employeeCode,
        })
          .session(session)
          .lean();

        if (existingEmployee) {
          throw createEmployeeError(
            ERROR_MESSAGES.DUPLICATE_RESOURCE,
            HTTP_STATUS.CONFLICT,
            ERROR_CODES.DUPLICATE_RESOURCE,
          );
        }

        const { password, ...employeeData } = input;
        const passwordHash = await hashPassword(password);

        const [employee] = await EmployeeModel.create(
          [
            {
              ...employeeData,
              organizationId,
              passwordHash,
            },
          ],
          { session },
        );

        if (!employee) {
          throw createEmployeeError(
            ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
            HTTP_STATUS.INTERNAL_SERVER_ERROR,
            ERROR_CODES.INTERNAL_SERVER_ERROR,
          );
        }

        await OrganizationMembershipModel.create(
          [
            {
              organizationId,
              memberType: "employee",
              memberId: employee._id,
              role: "employee",
              permissions: [],
              status: "active",
            },
          ],
          { session },
        );

        const employeeObject = employee.toObject();
        delete employeeObject.passwordHash;

        safeEmployee = {
          ...employeeObject,
          hasAccount: true,
        };
      });
    } finally {
      await session.endSession();
    }

    if (!safeEmployee) {
      throw createEmployeeError(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_SERVER_ERROR,
      );
    }

    return safeEmployee;
  } catch (error) {
    handleDuplicateEmployeeError(error);
  }
}

export async function getEmployeeById(
  organizationId: string,
  adminId: string,
  id: string,
) {
  await assertOrganizationPermission(
    organizationId,
    adminId,
    "employees.view",
  );

  const employee = await EmployeeModel.findOne({
    _id: id,
    organizationId,
  })
    .select("+passwordHash")
    .lean();

  if (!employee) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  const { passwordHash, ...safeEmployee } = employee;

  return {
    ...safeEmployee,
    hasAccount: Boolean(passwordHash),
  };
}

export async function getEmployeeByEmployeeId(id: string) {
  const employee = await EmployeeModel.findById(id)
    .select("+passwordHash")
    .lean();

  if (!employee) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  const { passwordHash, ...safeEmployee } = employee;

  return {
    ...safeEmployee,
    hasAccount: Boolean(passwordHash),
  };
}

export async function listEmployees(
  organizationId: string,
  adminId: string,
  options?: {
    includeInactive?: boolean;
    limit?: number;
    skip?: number;
  },
) {
  await assertOrganizationPermission(
    organizationId,
    adminId,
    "employees.view",
  );

  const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
  const skip = Math.max(options?.skip ?? 0, 0);

  const filter = {
    organizationId,
    ...(options?.includeInactive ? {} : { isActive: true }),
  };

  const [employees, total] = await Promise.all([
    EmployeeModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    EmployeeModel.countDocuments(filter),
  ]);

  return {
    employees,
    pagination: {
      total,
      limit,
      skip,
      hasMore: skip + employees.length < total,
    },
  };
}

export async function updateEmployee(
  organizationId: string,
  adminId: string,
  id: string,
  input: UpdateEmployeeInput,
) {
  try {
    await assertOrganizationPermission(
      organizationId,
      adminId,
      "employees.update",
    );

    const employee = await EmployeeModel.findOne({
      _id: id,
      organizationId,
    });

    if (!employee) {
      throw createEmployeeError(
        ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
        HTTP_STATUS.NOT_FOUND,
        ERROR_CODES.EMPLOYEE_NOT_FOUND,
      );
    }

    const duplicateConditions = [];

    if (input.phoneNumber) {
      duplicateConditions.push({ phoneNumber: input.phoneNumber });
    }

    if (input.officialEmail) {
      duplicateConditions.push({ officialEmail: input.officialEmail });
    }

    if (duplicateConditions.length > 0) {
      const existingEmployee = await EmployeeModel.findOne({
        $or: duplicateConditions,
        _id: { $ne: id },
      }).lean();

      if (existingEmployee) {
        throw createEmployeeError(
          ERROR_MESSAGES.DUPLICATE_RESOURCE,
          HTTP_STATUS.CONFLICT,
          ERROR_CODES.DUPLICATE_RESOURCE,
        );
      }
    }

    const nextEmploymentType =
      input.employmentType ?? employee.employmentType;

    if (nextEmploymentType === "remote") {
      const isSwitchingToRemote =
        employee.employmentType !== "remote";

      if (isSwitchingToRemote && !input.homeLocation) {
        throw createEmployeeError(
          "Home location is required when switching an employee to remote.",
          HTTP_STATUS.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }

      if (!input.homeLocation && !employee.homeLocation) {
        throw createEmployeeError(
          "Home location is required for remote employees.",
          HTTP_STATUS.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }
    }

    if (nextEmploymentType === "office" && input.homeLocation) {
      throw createEmployeeError(
        "Office employees must not have a home location.",
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    employee.set({
      ...(input.fullName !== undefined && {
        fullName: input.fullName,
      }),

      ...(input.designation !== undefined && {
        designation: input.designation,
      }),

      ...(input.officialEmail !== undefined && {
        officialEmail: input.officialEmail,
      }),

      ...(input.phoneNumber !== undefined && {
        phoneNumber: input.phoneNumber,
      }),

      ...(input.employmentType !== undefined && {
        employmentType: input.employmentType,
      }),

      ...(input.department !== undefined && {
        department: input.department,
      }),

      ...(input.homeLocation !== undefined && {
        homeLocation: input.homeLocation,
      }),
    });

    if (nextEmploymentType === "office") {
      employee.set("homeLocation", undefined);
    }

    const updatedEmployee = await employee.save();

    const safeEmployee = updatedEmployee.toObject();
    delete safeEmployee.passwordHash;

    return safeEmployee;
  } catch (error) {
    handleDuplicateEmployeeError(error);
  }
}

export async function deactivateEmployee(
  organizationId: string,
  adminId: string,
  id: string,
) {
  await assertOrganizationPermission(
    organizationId,
    adminId,
    "employees.deactivate",
  );

const employee = await EmployeeModel.findOneAndUpdate(
  {
    _id: id,
    organizationId,
    isActive: true,
  },
  {
    $set: {
      isActive: false,
    },
    $inc: {
      tokenVersion: 1,
    },
  },
  {
    new: true,
    runValidators: true,
  },
).lean();

  if (!employee) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  return employee;
}

export async function createEmployeeAccount(
  organizationId: string,
  adminId: string,
  id: string,
  password: string,
) {
  await assertOrganizationPermission(
    organizationId,
    adminId,
    "employees.update",
  );

  const employee = await EmployeeModel.findOne({
    _id: id,
    organizationId,
  }).select("+passwordHash");

  if (!employee) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  if (!employee.isActive) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_INACTIVE,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.EMPLOYEE_INACTIVE,
    );
  }

  if (employee.passwordHash) {
    throw createEmployeeError(
      ERROR_MESSAGES.DUPLICATE_RESOURCE,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.DUPLICATE_RESOURCE,
    );
  }

  const passwordHash = await hashPassword(password);

  const result = await EmployeeModel.updateOne(
    {
      _id: id,
      organizationId,
      passwordHash: { $exists: false },
    },
    {
      $set: { passwordHash },
    },
  );

  if (result.modifiedCount !== 1) {
    throw createEmployeeError(
      ERROR_MESSAGES.DUPLICATE_RESOURCE,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.DUPLICATE_RESOURCE,
    );
  }

  const updatedEmployee = await EmployeeModel.findOne({
    _id: id,
    organizationId,
  })
    .select("+passwordHash")
    .lean();

  if (!updatedEmployee) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  const { passwordHash: savedPasswordHash, ...safeEmployee } =
    updatedEmployee;

  return {
    ...safeEmployee,
    hasAccount: Boolean(savedPasswordHash),
  };
}



export async function resetEmployeePassword(
  organizationId: string,
  adminId: string,
  employeeId: string,
  temporaryPassword: string,
) {
  await assertOrganizationPermission(
    organizationId,
    adminId,
    "employees.update",
  );

  const employee = await EmployeeModel.findOne({
    _id: employeeId,
    organizationId,
    isActive: true,
  }).select("+passwordHash");

  if (!employee) {
    throw createEmployeeError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  if (!employee.passwordHash) {
    throw createEmployeeError(
      "This employee does not have a login account yet.",
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.CONFLICT,
    );
  }

  const passwordHash = await hashPassword(temporaryPassword);

  const result = await EmployeeModel.updateOne(
    {
      _id: employeeId,
      organizationId,
      isActive: true,
      passwordHash: employee.passwordHash,
    },
    {
      $set: {
        passwordHash,
        mustChangePassword: true,
      },
      $inc: {
        tokenVersion: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw createEmployeeError(
      ERROR_MESSAGES.PASSWORD_UPDATE_CONFLICT,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.PASSWORD_UPDATE_CONFLICT,
    );
  }

  return {
    message: "Employee password reset successfully. They must change it at their next login.",
  };
}
