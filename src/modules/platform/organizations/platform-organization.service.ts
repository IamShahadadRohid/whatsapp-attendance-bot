
import { hashPassword } from "../../../common/security/password.js";
import mongoose from "mongoose";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import { AdminModel } from "../../auth/admin.model.js";
import { OrganizationMembershipModel } from "../../organizations/members/organization-membership.model.js";
import { CompanySchedule } from "../../schedules/schedule.model.js";

import {
  OrganizationRoleModel,
} from "../../identity/roles/organization-role.model.js";

import { PlatformOrganizationModel } from "./platform-organization.model.js";

import type {
  CreatePlatformOrganizationInput,
  ListPlatformOrganizationsInput,
  UpdatePlatformOrganizationInput,
  UpdateOrganizationStatusInput,
} from "./platform-organization.schema.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function isDuplicateSlugError(error: unknown): boolean {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    error.code !== 11000
  ) {
    return false;
  }

  if (
    "keyPattern" in error &&
    typeof error.keyPattern === "object"
  ) {
    return (
      error.keyPattern !== null &&
      "slug" in error.keyPattern
    );
  }

  if (
    "keyValue" in error &&
    typeof error.keyValue === "object"
  ) {
    return (
      error.keyValue !== null &&
      "slug" in error.keyValue
    );
  }

  return false;
}

export async function createPlatformOrganization(
  input: CreatePlatformOrganizationInput,
) {
  const passwordHash = await hashPassword(
    input.initialAdmin.password,
  );

  const settings = {
    timezone: input.settings?.timezone ?? "Asia/Dhaka",
    currency: input.settings?.currency ?? "BDT",
    officeRadiusMeters:
      input.settings?.officeRadiusMeters ?? 40,
    ...(input.settings?.officeLocation
      ? { officeLocation: input.settings.officeLocation }
      : {}),
  };

  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async () => {
      const [admin] = await AdminModel.create(
        [
          {
            fullName: input.initialAdmin.fullName,
            email: input.initialAdmin.email,
            passwordHash,
            role: "manager",
            isActive: true,
          },
        ],
        { session },
      );

      if (!admin) {
        throw new AppError(
          ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
          HTTP_STATUS.INTERNAL_SERVER_ERROR,
          ERROR_CODES.INTERNAL_SERVER_ERROR,
        );
      }

      const [organization] =
        await PlatformOrganizationModel.create(
          [
            {
              name: input.name,
              slug: input.slug,
              ownerAdminId: admin._id,
              subscriptionId: input.subscriptionId ?? null,
              settings,
            },
          ],
          { session },
        );

      if (!organization) {
        throw new AppError(
          ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
          HTTP_STATUS.INTERNAL_SERVER_ERROR,
          ERROR_CODES.INTERNAL_SERVER_ERROR,
        );
      }

      // Create the organization's default schedule.
      await CompanySchedule.create(
        [
          {
            organizationId: organization._id,
            key: "company",
            timeZone: settings.timezone,
          },
        ],
        { session },
      );

      // Create the default Organization Roles.
      // These roles belong exclusively to this organization.
      await OrganizationRoleModel.create(
        [
          {
            organizationId: organization._id,
            key: "owner",
            name: "Owner",
          },
          {
            organizationId: organization._id,
            key: "admin",
            name: "Admin",
          },
          {
            organizationId: organization._id,
            key: "hr",
            name: "HR",
          },
        ],
        { session },
      );

      // Preserve the existing legacy organization membership.
      await OrganizationMembershipModel.create(
        [
          {
            organizationId: organization._id,
            memberType: "admin",
            memberId: admin._id,
            role: "owner",
            permissions: [],
            status: "active",
          },
        ],
        { session },
      );

      return {
        ...organization.toObject(),
        ownerAdmin: {
          _id: admin._id,
          fullName: admin.fullName,
          email: admin.email,
          role: admin.role,
          isActive: admin.isActive,
        },
      };
    });

    return result;
  } catch (error) {
    if (isDuplicateSlugError(error)) {
      throw new AppError(
        ERROR_MESSAGES.ORGANIZATION_ALREADY_EXISTS,
        HTTP_STATUS.CONFLICT,
        ERROR_CODES.ORGANIZATION_ALREADY_EXISTS,
      );
    }

    if (isDuplicateKeyError(error)) {
      throw new AppError(
        ERROR_MESSAGES.DUPLICATE_RESOURCE,
        HTTP_STATUS.CONFLICT,
        ERROR_CODES.DUPLICATE_RESOURCE,
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

export async function listPlatformOrganizations(
  input: ListPlatformOrganizationsInput,
) {
  const { page, limit, search, status } = input;

  const filter: Record<string, unknown> = {};

  if (status) {
    filter.status = status;
  }

  if (search) {
    const searchRegex = new RegExp(
      escapeRegex(search),
      "i",
    );

    filter.$or = [
      { name: searchRegex },
      { slug: searchRegex },
    ];
  }

  const skip = (page - 1) * limit;

  const [organizations, total] = await Promise.all([
    PlatformOrganizationModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    PlatformOrganizationModel.countDocuments(filter),
  ]);

  return {
    organizations,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getPlatformOrganizationById(
  id: string,
) {
  return PlatformOrganizationModel.findById(id).lean();
}

export async function updatePlatformOrganization(
  id: string,
  input: UpdatePlatformOrganizationInput,
) {
  const update: Record<string, unknown> = {};

  if (input.name !== undefined) {
    update.name = input.name;
  }

  if (input.slug !== undefined) {
    update.slug = input.slug;
  }

  if (input.settings) {
    for (const [key, value] of Object.entries(
      input.settings,
    )) {
      if (value !== undefined) {
        update[`settings.${key}`] = value;
      }
    }
  }

  return PlatformOrganizationModel.findByIdAndUpdate(
    id,
    { $set: update },
    {
      new: true,
      runValidators: true,
    },
  ).lean();
}

export async function updatePlatformOrganizationStatus(
  id: string,
  input: UpdateOrganizationStatusInput,
) {
  return PlatformOrganizationModel.findByIdAndUpdate(
    id,
    {
      $set: {
        status: input.status,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();
}
