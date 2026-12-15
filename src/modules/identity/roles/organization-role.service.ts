
import { Types } from "mongoose";

import {
  OrganizationRoleModel,
} from "./organization-role.model.js";

import type {
  OrganizationRoleKey,
} from "../../../constants/organization-permissions.js";

const DEFAULT_ROLES = [
  { key: "owner", name: "Owner" },
  { key: "admin", name: "Admin" },
  { key: "hr", name: "HR" },
] as const;

export type DefaultOrganizationRoleIds = Record<
  OrganizationRoleKey,
  Types.ObjectId
>;

export async function ensureDefaultOrganizationRoles(
  organizationId: Types.ObjectId,
): Promise<DefaultOrganizationRoleIds> {
  await OrganizationRoleModel.bulkWrite(
    DEFAULT_ROLES.map((role) => ({
      updateOne: {
        filter: {
          organizationId,
          key: role.key,
        },
        update: {
          $setOnInsert: {
            organizationId,
            key: role.key,
            name: role.name,
          },
        },
        upsert: true,
      },
    })),
    {
      ordered: true,
    },
  );

  const roles = await OrganizationRoleModel.find({
    organizationId,
    key: {
      $in: DEFAULT_ROLES.map((role) => role.key),
    },
  })
    .select("_id key")
    .lean();

  const roleIds = new Map(
    roles.map((role) => [
      role.key,
      role._id,
    ]),
  );

  const owner = roleIds.get("owner");
  const admin = roleIds.get("admin");
  const hr = roleIds.get("hr");

  if (!owner || !admin || !hr) {
    throw new Error(
      "Default organization roles could not be created.",
    );
  }

  return {
    owner,
    admin,
    hr,
  };
}
