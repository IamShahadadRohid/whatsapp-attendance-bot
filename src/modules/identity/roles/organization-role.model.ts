
import {
  Schema,
  model,
  type InferSchemaType,
} from "mongoose";

import {
  ORGANIZATION_ROLE_KEYS,
} from "../../../constants/organization-permissions.js";

const organizationRoleSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      immutable: true,
    },

    key: {
      type: String,
      enum: ORGANIZATION_ROLE_KEYS,
      required: true,
      immutable: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 50,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "organization_roles",
  },
);

organizationRoleSchema.index(
  {
    organizationId: 1,
    key: 1,
  },
  {
    unique: true,
    name: "unique_organization_role_key",
  },
);

export type OrganizationRole = InferSchemaType<
  typeof organizationRoleSchema
>;

export const OrganizationRoleModel = model(
  "OrganizationRole",
  organizationRoleSchema,
);
