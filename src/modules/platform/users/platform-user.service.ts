import {
  hashPassword,
  verifyPassword,
} from "../../../common/security/password.js";

import { AppError } from "../../../common/errors/app-error.js";
import { ERROR_CODES } from "../../../common/errors/error-codes.js";
import { ERROR_MESSAGES } from "../../../common/errors/error-messages.js";
import { HTTP_STATUS } from "../../../common/errors/error-status.js";

import {
  PlatformUserModel,
  type PlatformRole,
} from "./platform-user.model.js";

import {
  PLATFORM_ROLE_DEFAULT_PERMISSIONS,
  type PlatformPermission,
} from "../permissions/platform-permissions.js";

import type {
  ChangePlatformPasswordInput,
  CreatePlatformUserInput,
  ListPlatformUsersInput,
  UpdatePlatformUserInput,
} from "./platform-user.schema.js";

type PlatformActor = {
  platformUserId: string;
  role: PlatformRole;
  permissions: PlatformPermission[];
};

type ManagedPlatformRole = "platform_admin" | "platform_support";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function permissionDenied(): AppError {
  return new AppError(
    ERROR_MESSAGES.PERMISSION_DENIED,
    HTTP_STATUS.FORBIDDEN,
    ERROR_CODES.PERMISSION_DENIED,
  );
}

function resolvePermissions(
  role: ManagedPlatformRole,
  requestedPermissions: PlatformPermission[] | undefined,
  actor: PlatformActor,
): PlatformPermission[] {
  const permissions =
    requestedPermissions ??
    PLATFORM_ROLE_DEFAULT_PERMISSIONS[role];

  if (actor.role === "platform_owner") {
    return [...permissions];
  }

  const actorPermissions = new Set(actor.permissions);

  if (permissions.some((permission) => !actorPermissions.has(permission))) {
    throw permissionDenied();
  }

  return [...permissions];
}

export async function createPlatformUser(
  input: CreatePlatformUserInput,
  actor: PlatformActor,
) {
  // The platform owner is created through the protected bootstrap process.
  // Platform-user management must never create another owner.
  if ((input.role as string) === "platform_owner") {
    throw permissionDenied();
  }

  const role = input.role as ManagedPlatformRole;

  const permissions = resolvePermissions(
    role,
    input.permissions,
    actor,
  );

  const passwordHash = await hashPassword(input.password);

  const platformUser = await PlatformUserModel.create({
    fullName: input.fullName,
    email: input.email,
    passwordHash,
    role,
    permissions,
    isActive: true,
  });

  return PlatformUserModel.findById(platformUser._id)
    .select("-passwordHash")
    .lean();
}

export async function listPlatformUsers(
  input: ListPlatformUsersInput,
) {
  const { page, limit, search, role } = input;

  const filter: Record<string, unknown> = {
    role: role
      ? role
      : { $in: ["platform_admin", "platform_support"] },
  };

  if (search) {
    const searchRegex = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { fullName: searchRegex },
      { email: searchRegex },
    ];
  }

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    PlatformUserModel.find(filter)
      .select("-passwordHash")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    PlatformUserModel.countDocuments(filter),
  ]);

  return {
    users,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getPlatformUserById(id: string) {
  return PlatformUserModel.findOne({
    _id: id,
    role: { $in: ["platform_admin", "platform_support"] },
  })
    .select("-passwordHash")
    .lean();
}

export async function updatePlatformUser(
  id: string,
  actor: PlatformActor,
  input: UpdatePlatformUserInput,
) {
  const isSelfUpdate = id === actor.platformUserId;

  if (
    isSelfUpdate &&
    (input.role !== undefined || input.permissions !== undefined)
  ) {
    throw permissionDenied();
  }

  const update: {
    fullName?: string;
    email?: string;
    role?: ManagedPlatformRole;
    permissions?: PlatformPermission[];
  } = {};

  if (input.fullName !== undefined) {
    update.fullName = input.fullName;
  }

  if (input.email !== undefined) {
    update.email = input.email;
  }

  if (input.role !== undefined) {
    if ((input.role as string) === "platform_owner") {
      throw permissionDenied();
    }

    update.role = input.role as ManagedPlatformRole;
  }

  if (input.permissions !== undefined || input.role !== undefined) {
    const effectiveRole =
      update.role ??
      (
        await PlatformUserModel.findOne({
          _id: id,
          role: { $in: ["platform_admin", "platform_support"] },
        }).select("role").lean()
      )?.role;

    if (
      effectiveRole !== "platform_admin" &&
      effectiveRole !== "platform_support"
    ) {
      return null;
    }

    update.permissions = resolvePermissions(
      effectiveRole,
      input.permissions,
      actor,
    );
  }

  const updateOperations: {
    $set: typeof update;
    $inc?: { tokenVersion: number };
  } = {
    $set: update,
  };

  // Changing a role invalidates all existing access tokens for that user.
  if (input.role !== undefined) {
    updateOperations.$inc = {
      tokenVersion: 1,
    };
  }

  return PlatformUserModel.findOneAndUpdate(
    {
      _id: id,
      role: { $in: ["platform_admin", "platform_support"] },
    },
    updateOperations,
    {
      new: true,
      runValidators: true,
    },
  )
    .select("-passwordHash")
    .lean();
}

export async function setPlatformUserActiveStatus(
  id: string,
  actor: PlatformActor,
  isActive: boolean,
) {
  if (id === actor.platformUserId && !isActive) {
    throw permissionDenied();
  }

  const updatedUser = await PlatformUserModel.findOneAndUpdate(
    {
      _id: id,
      role: { $in: ["platform_admin", "platform_support"] },
      isActive: { $ne: isActive },
    },
    {
      $set: { isActive },
      $inc: {
        tokenVersion: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  )
    .select("-passwordHash")
    .lean();

  if (updatedUser) {
    return updatedUser;
  }

  // Return the existing user if the requested status is already set.
  // Do not increment tokenVersion unnecessarily.
  return PlatformUserModel.findOne({
    _id: id,
    role: { $in: ["platform_admin", "platform_support"] },
    isActive,
  })
    .select("-passwordHash")
    .lean();
}

export async function changePlatformPassword(
  platformUserId: string,
  input: ChangePlatformPasswordInput,
) {
  const platformUser = await PlatformUserModel.findById(
    platformUserId,
  ).select("+passwordHash");

  if (!platformUser || !platformUser.isActive) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const passwordMatches = await verifyPassword(
    platformUser.passwordHash,
    input.currentPassword,
  );

  if (!passwordMatches) {
    throw new AppError(
      ERROR_MESSAGES.INVALID_CREDENTIALS,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  }

  const newPasswordHash = await hashPassword(input.newPassword);
  const currentTokenVersion = platformUser.tokenVersion ?? 0;

  const result = await PlatformUserModel.updateOne(
    {
      _id: platformUserId,
      passwordHash: platformUser.passwordHash,
      $or: [
        { tokenVersion: currentTokenVersion },
        { tokenVersion: { $exists: false } },
      ],
    },
    {
      $set: {
        passwordHash: newPasswordHash,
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
    message: "Password changed successfully. Please log in again.",
  };
}