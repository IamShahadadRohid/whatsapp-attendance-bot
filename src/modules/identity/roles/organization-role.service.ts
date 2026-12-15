
import { Types } from "mongoose";

import {
  OrganizationRoleModel,
} from "./organization-role.model.js";

const DEFAULT_ROLES = [
  { key: "owner", name: "Owner" },
  { key: "admin", name: "Admin" },
  { key: "hr", name: "HR" },
] as const;

export async function ensureDefaultOrganizationRoles(
  organizationId: Types.ObjectId,
): Promise<void> {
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
}
