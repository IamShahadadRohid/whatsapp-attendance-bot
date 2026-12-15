
export const ORGANIZATION_ROLE_KEYS = [
  "owner",
  "admin",
  "hr",
] as const;

export type OrganizationRoleKey =
  (typeof ORGANIZATION_ROLE_KEYS)[number];

export const ORGANIZATION_PERMISSIONS = [
  "organization.dashboard.view",

  "organization.members.view",
  "organization.members.manage",
  "organization.accounts.view",
  "organization.accounts.manage",
  "organization.roles.view",
  "organization.roles.manage",

  "employees.view",
  "employees.create",
  "employees.update",
  "employees.deactivate",

  "attendance.view",
  "attendance.manage",
  "attendance.review",
  "attendance.correct",

  "schedules.view",
  "schedules.manage",

  "departments.view",
  "departments.manage",

  "leave.view",
  "leave.manage",
  "leave.approve",

  "payroll.view",
  "payroll.manage",
  "payroll.process",

  "reports.view",
  "reports.export",

  "organization.settings.view",
  "organization.settings.manage",
] as const;

export type OrganizationPermission =
  (typeof ORGANIZATION_PERMISSIONS)[number];

const ALL_ORGANIZATION_PERMISSIONS:
  readonly OrganizationPermission[] =
    ORGANIZATION_PERMISSIONS;

const HR_PERMISSIONS: readonly OrganizationPermission[] = [
  "organization.dashboard.view",

  "employees.view",
  "employees.create",
  "employees.update",
  "employees.deactivate",

  "attendance.view",
  "attendance.manage",
  "attendance.review",

  "schedules.view",
  "schedules.manage",

  "departments.view",
  "departments.manage",

  "leave.view",
  "leave.manage",
  "leave.approve",

  "payroll.view",
  "payroll.manage",
  "payroll.process",

  "reports.view",
  "reports.export",
];

export const ORGANIZATION_ROLE_PERMISSIONS: Record<
  OrganizationRoleKey,
  readonly OrganizationPermission[]
> = {
  owner: ALL_ORGANIZATION_PERMISSIONS,
  admin: ALL_ORGANIZATION_PERMISSIONS,
  hr: HR_PERMISSIONS,
};

export function hasOrganizationPermission(
  role: OrganizationRoleKey,
  permission: OrganizationPermission,
): boolean {
  return ORGANIZATION_ROLE_PERMISSIONS[role].includes(
    permission,
  );
}
