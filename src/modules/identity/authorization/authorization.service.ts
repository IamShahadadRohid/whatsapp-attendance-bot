
import {
  ORGANIZATION_PERMISSIONS,
  ORGANIZATION_ROLE_KEYS,
  hasOrganizationPermission,
} from "../../../constants/organization-permissions.js";

import {
  PLATFORM_ACCOUNT_ROLES,
  type PlatformAccountRole,
} from "../accounts/platform-account.model.js";

import type {
  OrganizationPermission,
  OrganizationRoleKey,
} from "../../../constants/organization-permissions.js";

export function isOrganizationRoleKey(
  value: unknown,
): value is OrganizationRoleKey {
  return (
    typeof value === "string" &&
    (ORGANIZATION_ROLE_KEYS as readonly string[]).includes(value)
  );
}

export function isOrganizationPermission(
  value: unknown,
): value is OrganizationPermission {
  return (
    typeof value === "string" &&
    (ORGANIZATION_PERMISSIONS as readonly string[]).includes(value)
  );
}

export function isPlatformRole(
  value: unknown,
): value is PlatformAccountRole {
  return (
    typeof value === "string" &&
    (PLATFORM_ACCOUNT_ROLES as readonly string[]).includes(value)
  );
}

export function canOrganizationRole(
  role: unknown,
  permission: unknown,
): boolean {
  if (
    !isOrganizationRoleKey(role) ||
    !isOrganizationPermission(permission)
  ) {
    return false;
  }

  return hasOrganizationPermission(role, permission);
}
