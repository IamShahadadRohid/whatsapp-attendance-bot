
import jwt from "jsonwebtoken";

import { AdminModel } from "./admin.model.js";
import type {
  LoginInput,
  EmployeeLoginInput,
  ChangeEmployeePasswordInput,
  ChangeAdminPasswordInput,
} from "./auth.schema.js";

import type { AdminOrganizationContext } from "./auth.types.js";

import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../common/errors/error-status.js";
import { hashPassword, verifyPassword } from "../../common/security/password.js";

import { env } from "../../config/env.js";

import { APP_NAME } from "../../constants/app.constants.js";
import { AUTH_TOKEN } from "../../constants/auth.constants.js";
import { RESPONSE_MESSAGES } from "../../constants/response.constants.js";

import { EmployeeModel, type Employee } from "../employees/employee.model.js";
import { OrganizationMembershipModel } from "../organizations/members/organization-membership.model.js";
import { PlatformOrganizationModel } from "../platform/organizations/platform-organization.model.js";

const REMOTE_ATTENDANCE_RADIUS_METERS = 25;

export async function getEmployeeAttendanceLocation(
  employee: Pick<Employee, "organizationId" | "employmentType" | "homeLocation">,
) {
  const organization = await PlatformOrganizationModel.findOne({
    _id: employee.organizationId,
    status: "active",
  })
    .select("settings.officeLocation settings.officeRadiusMeters")
    .lean();

  if (!organization) {
    throw new AppError(
      ERROR_MESSAGES.ORGANIZATION_SUSPENDED,
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.ORGANIZATION_SUSPENDED,
    );
  }

  if (employee.employmentType === "remote") {
    if (!employee.homeLocation) return null;

    return {
      latitude: employee.homeLocation.latitude,
      longitude: employee.homeLocation.longitude,
      radiusMeters: REMOTE_ATTENDANCE_RADIUS_METERS,
      label: "approved home location" as const,
    };
  }

  const officeLocation = organization.settings?.officeLocation;

  if (!officeLocation) return null;

  return {
    latitude: officeLocation.latitude,
    longitude: officeLocation.longitude,
    radiusMeters: organization.settings.officeRadiusMeters ?? 40,
    label: "office" as const,
  };
}

export async function getAdminOrganizations(
  adminId: string,
): Promise<AdminOrganizationContext[]> {
  const memberships = await OrganizationMembershipModel.find({
    memberType: "admin",
    memberId: adminId,
    status: "active",
  })
    .select("organizationId role permissions")
    .lean();

  if (memberships.length === 0) {
    return [];
  }

  const organizations = await PlatformOrganizationModel.find({
    _id: {
      $in: memberships.map((membership) => membership.organizationId),
    },
    status: "active",
  })
    .select("_id name slug")
    .lean();

  const membershipByOrganizationId = new Map(
    memberships.map((membership) => [
      membership.organizationId.toString(),
      membership,
    ]),
  );

  return organizations.flatMap((organization) => {
    const organizationId = organization._id.toString();
    const membership = membershipByOrganizationId.get(organizationId);

    if (!membership) {
      return [];
    }

    return [
      {
        id: organizationId,
        name: organization.name,
        slug: organization.slug,
        role: membership.role,
        permissions: membership.permissions ?? [],
      },
    ];
  });
}

export async function loginAdmin(input: LoginInput) {
  const admin = await AdminModel.findOne({
    email: input.email,
    role: "manager",
  }).select("+passwordHash");

  if (!admin || !admin.isActive) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const passwordMatches = await verifyPassword(
    admin.passwordHash,
    input.password,
  );

  if (!passwordMatches) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const organizations = await getAdminOrganizations(admin.id);

  const activeOrganizationId =
    organizations.length === 1
      ? organizations.at(0)?.id ?? null
      : null;

  const accessToken = jwt.sign(
    {
      accountType: "admin",
      role: admin.role,
      tokenVersion: admin.tokenVersion ?? 0,
    },
    env.JWT_SECRET,
    {
      subject: admin.id,
      issuer: APP_NAME,
      audience: APP_NAME,
      expiresIn: AUTH_TOKEN.ACCESS_TOKEN_EXPIRES_IN,
    },
  );

  return {
    accessToken,
    tokenType: AUTH_TOKEN.TYPE,
    expiresIn: AUTH_TOKEN.ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    admin: {
      id: admin.id,
      fullName: admin.fullName,
      email: admin.email,
      role: admin.role,
    },
    organizations,
    activeOrganizationId,
  };
}

export async function loginEmployee(input: EmployeeLoginInput) {
  const employee = await EmployeeModel.findOne({
    phoneNumber: input.phoneNumber,
  }).select("+passwordHash");

  if (!employee || !employee.isActive || !employee.passwordHash) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const passwordMatches = await verifyPassword(
    employee.passwordHash,
    input.password,
  );

  if (!passwordMatches) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const attendanceLocation =
    await getEmployeeAttendanceLocation(employee);

  const accessToken = jwt.sign(
    {
      accountType: "employee",
      role: "employee",
      tokenVersion: employee.tokenVersion ?? 0,
    },
    env.JWT_SECRET,
    {
      subject: employee.id,
      issuer: APP_NAME,
      audience: APP_NAME,
      expiresIn: AUTH_TOKEN.ACCESS_TOKEN_EXPIRES_IN,
    },
  );

  return {
    accessToken,
    tokenType: AUTH_TOKEN.TYPE,
    expiresIn: AUTH_TOKEN.ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    employee: {
      id: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      designation: employee.designation,
      phoneNumber: employee.phoneNumber,
      officialEmail: employee.officialEmail,
      attendanceLocation,
      employmentType: employee.employmentType,
      ...(employee.employmentType === "remote" && employee.homeLocation
        ? {
            homeLocation: {
              latitude: employee.homeLocation.latitude,
              longitude: employee.homeLocation.longitude,
            },
          }
        : {}),
      mustChangePassword: employee.mustChangePassword,
    },
  };
}

export async function changeEmployeePassword(
  employeeId: string,
  input: ChangeEmployeePasswordInput,
) {
  const employee = await EmployeeModel.findById(employeeId).select(
    "+passwordHash",
  );

  if (!employee || !employee.isActive || !employee.passwordHash) {
    throw new AppError(
      ERROR_MESSAGES.EMPLOYEE_NOT_FOUND,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.EMPLOYEE_NOT_FOUND,
    );
  }

  const currentPasswordMatches = await verifyPassword(
    employee.passwordHash,
    input.currentPassword,
  );

  if (!currentPasswordMatches) {
    throw new AppError(
      ERROR_MESSAGES.INCORRECT_CURRENT_PASSWORD,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INCORRECT_CURRENT_PASSWORD,
    );
  }

  const passwordUnchanged = await verifyPassword(
    employee.passwordHash,
    input.newPassword,
  );

  if (passwordUnchanged) {
    throw new AppError(
      ERROR_MESSAGES.PASSWORD_UNCHANGED,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.PASSWORD_UNCHANGED,
    );
  }

  const passwordHash = await hashPassword(input.newPassword);

  const result = await EmployeeModel.updateOne(
    {
      _id: employeeId,
      passwordHash: employee.passwordHash,
      isActive: true,
    },
    {
      $set: {
        passwordHash,
        mustChangePassword: false,
      },
      $inc: {
        tokenVersion: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(
      ERROR_MESSAGES.PASSWORD_UPDATE_CONFLICT,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.PASSWORD_UPDATE_CONFLICT,
    );
  }

  return {
    message: RESPONSE_MESSAGES.PASSWORD_CHANGED,
  };
}

export async function logoutEmployee(employeeId: string) {
  const result = await EmployeeModel.updateOne(
    {
      _id: employeeId,
      isActive: true,
    },
    {
      $inc: {
        tokenVersion: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(
      ERROR_MESSAGES.UNAUTHENTICATED,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHENTICATED,
    );
  }

  return {
    message: "Logged out successfully.",
  };
}

export async function logoutAdmin(adminId: string) {
  const result = await AdminModel.updateOne(
    {
      _id: adminId,
      role: "manager",
      isActive: true,
    },
    {
      $inc: {
        tokenVersion: 1,
      },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(
      ERROR_MESSAGES.UNAUTHENTICATED,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHENTICATED,
    );
  }

  return {
    message: "Logged out successfully.",
  };
}

export async function changeAdminPassword(
  adminId: string,
  input: ChangeAdminPasswordInput,
) {
  const admin = await AdminModel.findById(adminId).select("+passwordHash");

  if (!admin || !admin.isActive || !admin.passwordHash) {
    throw new AppError(
      ERROR_MESSAGES.UNAUTHENTICATED,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHENTICATED,
    );
  }

  const currentPasswordMatches = await verifyPassword(
    admin.passwordHash,
    input.currentPassword,
  );

  if (!currentPasswordMatches) {
    throw new AppError(
      ERROR_MESSAGES.INCORRECT_CURRENT_PASSWORD,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INCORRECT_CURRENT_PASSWORD,
    );
  }

  const passwordUnchanged = await verifyPassword(
    admin.passwordHash,
    input.newPassword,
  );

  if (passwordUnchanged) {
    throw new AppError(
      ERROR_MESSAGES.PASSWORD_UNCHANGED,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.PASSWORD_UNCHANGED,
    );
  }

  const passwordHash = await hashPassword(input.newPassword);

  const result = await AdminModel.updateOne(
    {
      _id: adminId,
      passwordHash: admin.passwordHash,
      isActive: true,
    },
    {
      $set: { passwordHash },
      $inc: { tokenVersion: 1 },
    },
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(
      ERROR_MESSAGES.PASSWORD_UPDATE_CONFLICT,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.PASSWORD_UPDATE_CONFLICT,
    );
  }

  return {
    message: RESPONSE_MESSAGES.PASSWORD_CHANGED,
  };
}
