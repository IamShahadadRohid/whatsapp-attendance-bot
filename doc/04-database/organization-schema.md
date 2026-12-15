# Organization Domain — Database Schema

**Status:** Draft — proposed target database design  
**Version:** 1.1  
**Domain:** Organization Management  
**Database:** MongoDB  
**ODM:** Mongoose

## 1. Purpose

This document defines the proposed database structure for the Organization domain of Lead Bangladesh HRMS.

The Organization domain is responsible for:

- Organization records.
- Organization settings.
- Work locations.
- Departments.
- Designations.
- Organization roles.
- Organization permissions.
- Organization Account relationships.

The Organization domain provides the organizational foundation required by Employee Management, Attendance, Leave, Payroll, and other HRMS modules.

It must support strict multi-tenant isolation.

The design must remain compatible with the approved Identity Model and Authorization Model. It must also support incremental migration from the existing attendance SaaS without destroying production data or changing historical attendance results.

## 2. Design Principles

1. Every organization has its own independent tenant data.
2. Every organization-owned record must contain an `organizationId`.
3. Organization-owned references must belong to the same organization.
4. The backend must derive tenant context from the authenticated Organization Account.
5. Client-supplied organization IDs must never be trusted as authorization proof.
6. Platform permissions and organization permissions must remain separate.
7. Organization roles must never grant Platform access.
8. Employee Accounts must remain separate from Organization Accounts.
9. Every Organization Account has exactly one active Organization role.
10. The assigned role is stored directly in `organization_accounts.roleId`.
11. Multiple simultaneous Organization roles are not supported in the initial implementation.
12. Direct account-level permission overrides and role inheritance are not supported in the initial implementation.
13. Custom Organization roles are not included in the initial implementation.
14. Historical organization and attendance records must be preserved.
15. Schema changes must use incremental migrations.
16. Organization settings and security-sensitive changes must be auditable.
17. MongoDB references must be validated by backend services because MongoDB does not enforce conventional foreign keys.

## 3. Collection Overview

The proposed Organization domain uses these collections:

| Collection | Purpose |
|---|---|
| `organizations` | Main organization identity and lifecycle |
| `organization_settings` | Organization-wide configuration |
| `work_locations` | Office and other organization work locations |
| `departments` | Organization departments |
| `designations` | Organization job titles and designations |
| `organization_roles` | Organization-level role definitions |
| `organization_permissions` | Shared Organization permission catalogue |

The `organization_accounts` collection is owned by the Identity domain. It is referenced by this domain but must not be duplicated here.

The `employee_profiles` and `employee_accounts` collections are owned by the Employee and Identity domains respectively. Their relationships with Organization records are described here where relevant.

**Important role-design decision:** The initial implementation does not use an `organization_role_assignments` collection. Each Organization Account stores one authoritative `roleId`. Role changes update that field and create an audit record.

## 4. Organizations

### Collection: `organizations`

Represents a customer organization using Lead Bangladesh HRMS.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Organization identifier |
| `name` | String | Yes | Official organization name |
| `slug` | String | Yes | Normalized, URL-safe unique identifier |
| `legalName` | String | No | Registered legal name |
| `registrationNumber` | String | No | Business registration identifier |
| `industry` | String | No | Organization industry |
| `email` | String | No | Official contact email |
| `phone` | String | No | Official contact phone |
| `website` | String | No | Organization website |
| `logoAssetId` | ObjectId | No | Reference to a managed file asset |
| `address` | Object | No | Main organization address |
| `timezone` | String | Yes | IANA timezone |
| `currency` | String | Yes | ISO 4217 currency code |
| `status` | String | Yes | Organization lifecycle status |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |
| `deletedAt` | Date/null | No | Soft deletion timestamp |

### Address object

Proposed structure:

- `line1`
- `line2`
- `city`
- `district`
- `state`
- `postalCode`
- `countryCode`

Country codes must use one consistent ISO country-code format.

### Organization status

Initial proposed values:

- `pending`
- `active`
- `suspended`
- `archived`

Exact lifecycle transitions and permitted actors must be defined in the organization lifecycle workflow.

### Rules

- Organization slug must be unique after normalization.
- Slug normalization must be applied consistently during creation, updates, and migrations.
- Organization status changes must be audited.
- An archived organization must not be treated as an active tenant.
- Suspending an organization must not delete its data.
- Organization records must not be physically deleted as part of ordinary deactivation.
- Tenant access must be rejected when the organization is suspended or archived, subject to explicitly approved platform workflows.
- Organization identity changes must not rewrite historical attendance or payroll records.

### Indexes

- Unique index on normalized `slug`.
- Index on `status`.
- Index on `createdAt`.

## 5. Organization Settings

### Collection: `organization_settings`

Stores configurable organization-wide settings.

Settings are separated from the main Organization document so that configuration can evolve without making the Organization document excessively large.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Settings identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `general` | Object | Yes | General organization preferences |
| `localization` | Object | Yes | Locale, timezone, and currency preferences |
| `attendance` | Object | No | Attendance configuration or references |
| `leave` | Object | No | Leave configuration or references |
| `payroll` | Object | No | Payroll configuration or references |
| `employee` | Object | No | Employee management preferences |
| `notifications` | Object | No | Notification preferences |
| `version` | Number | Yes | Settings version |
| `updatedByAccountId` | ObjectId | No | Organization Account that last changed settings |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### General settings

Potential fields:

- `displayName`
- `defaultLanguage`
- `dateFormat`
- `timeFormat`
- `weekStartsOn`

### Localization settings

Potential fields:

- `timezone`
- `currency`
- `locale`

For the existing Lead Bangladesh attendance configuration, the documented values are:

- Timezone: `Asia/Dhaka`
- Currency: `BDT`

These are existing documented values. They must not automatically become mandatory defaults for every future organization.

### Rules

- One settings document per organization in the initial design.
- `organizationId` must be unique.
- The referenced organization must exist.
- `updatedByAccountId`, when supplied, must reference an authorized Organization Account belonging to the same organization.
- Settings changes must be audited.
- The `version` must increase when a settings change is committed.
- Timezone or attendance-policy changes must not silently recalculate historical attendance.
- Payroll configuration must be controlled by the relevant payroll permissions.
- Sensitive settings must not be exposed to unauthorized users.
- Module-specific configuration may later move into dedicated collections if its complexity or access requirements justify separation.

### Indexes

- Unique index on `organizationId`.

## 6. Work Locations

### Collection: `work_locations`

Stores physical and other approved work locations belonging to an organization.

Examples:

- Head Office.
- Branch Office.
- Remote Work Location.
- Project Site.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Work location identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Location name |
| `code` | String | No | Organization-specific location code |
| `type` | String | Yes | Location type |
| `address` | Object | No | Physical address |
| `coordinates` | Object | Conditional | Geographic coordinates |
| `attendanceEnabled` | Boolean | Yes | Whether location is available for attendance verification |
| `attendanceRadiusMeters` | Number | No | Permitted attendance radius |
| `status` | String | Yes | Active or inactive |
| `notes` | String | No | Additional description |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |
| `deletedAt` | Date/null | No | Soft deletion timestamp |

### Location types

Initial proposed values:

- `office`
- `branch`
- `remote`
- `project_site`
- `other`

### Coordinates

The application must select one consistent geographic representation.

For a simple coordinate object:

- `latitude`
- `longitude`

Coordinates must be validated against geographic ranges:

- Latitude: -90 through 90.
- Longitude: -180 through 180.

If MongoDB geospatial queries are required, use a GeoJSON `Point` representation with longitude first and latitude second:

`coordinates: { type: "Point", coordinates: [longitude, latitude] }`

A `2dsphere` index should only be created if the selected representation and query requirements need it.

The selected representation must remain compatible with the existing attendance location-verification service during migration.

### Rules

- Every work location belongs to exactly one organization.
- Location codes, when provided, must be unique within the organization.
- Attendance-enabled locations must contain all configuration required by the attendance verification workflow.
- Inactive locations must not be used for new attendance verification.
- Historical attendance records must preserve the location information used at the time of the event.
- Location changes must not rewrite historical attendance evidence.
- A location must not be physically deleted while referenced by historical or active records unless an approved archival and reference-preservation process exists.
- An employee's primary work location is optional.
- Multiple location assignments, temporary assignments, and remote-work policies are outside this collection's initial scope and must be designed with Scheduling and Attendance.

### Indexes

- Compound unique index on `{ organizationId, code }` using a partial filter for documents where `code` is present and valid.
- Index on `{ organizationId, status }`.
- Index on `{ organizationId, type }`.
- Geospatial index only if the selected GeoJSON representation requires it.

## 7. Departments

### Collection: `departments`

Represents an organization's internal departments.

Examples:

- Human Resources.
- Finance.
- Engineering.
- Operations.
- Sales.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Department identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Department name |
| `normalizedName` | String | Yes | Normalized name used for consistent uniqueness checks |
| `code` | String | No | Organization-specific department code |
| `description` | String | No | Department description |
| `parentDepartmentId` | ObjectId/null | No | Parent department |
| `headEmployeeId` | ObjectId/null | No | Department head Employee Profile |
| `status` | String | Yes | Active or inactive |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |
| `deletedAt` | Date/null | No | Soft deletion timestamp |

### Rules

- A department belongs to exactly one organization.
- A department may have a parent department.
- Parent and child departments must belong to the same organization.
- A department cannot be its own parent.
- Department hierarchy must not contain cycles.
- A department head, if assigned, must be an Employee Profile in the same organization.
- A department must not be physically deleted while employee or historical records still reference it.
- Deactivating a department must not delete employee or historical records.
- The initial design permits a department hierarchy, but hierarchy depth and additional restrictions remain implementation decisions.
- Department names must be normalized consistently during writes and migrations.

### Indexes

- Compound unique index on `{ organizationId, normalizedName }`.
- Compound unique index on `{ organizationId, code }` using a partial filter where `code` is present and valid.
- Index on `{ organizationId, status }`.
- Index on `{ organizationId, parentDepartmentId }`.
- Index on `{ organizationId, headEmployeeId }` when department-head queries require it.

## 8. Designations

### Collection: `designations`

Represents job titles or designations within an organization.

Examples:

- Software Engineer.
- HR Officer.
- Accountant.
- Operations Manager.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Designation identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Designation name |
| `normalizedName` | String | Yes | Normalized name used for consistent uniqueness checks |
| `code` | String | No | Organization-specific designation code |
| `description` | String | No | Description |
| `departmentId` | ObjectId/null | No | Associated department, if applicable |
| `level` | String/null | No | Optional grade or seniority level |
| `status` | String | Yes | Active or inactive |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |
| `deletedAt` | Date/null | No | Soft deletion timestamp |

### Rules

- A designation belongs to exactly one organization.
- An optional department reference must belong to the same organization.
- A designation may be shared by employees in the same organization.
- A designation must not be referenced by an employee in another organization.
- The employee's designation reference is optional until assigned.
- Deactivating a designation must preserve historical employee information.
- The initial design permits an organization-wide designation with an optional associated department. A stricter department-specific designation model is not assumed.
- Designation names must be normalized consistently during writes and migrations.

### Indexes

- Compound unique index on `{ organizationId, normalizedName }`.
- Compound unique index on `{ organizationId, code }` using a partial filter where `code` is present and valid.
- Index on `{ organizationId, departmentId }`.
- Index on `{ organizationId, status }`.

## 9. Organization Roles

### Collection: `organization_roles`

Stores the initial system-defined organization roles.

Initial roles:

- `owner`
- `admin`
- `hr`

The initial implementation does not support custom Organization roles.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Role identifier |
| `organizationId` | ObjectId | Yes | Organization to which this role belongs |
| `key` | String | Yes | Stable role identifier |
| `name` | String | Yes | Display name |
| `description` | String | No | Role description |
| `type` | String | Yes | System-defined role |
| `isSystem` | Boolean | Yes | Whether role is system-managed |
| `isAssignable` | Boolean | Yes | Whether the role can be assigned |
| `permissions` | Array of String | Yes | Permission identifiers |
| `status` | String | Yes | Active or inactive |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### Role model rules

- Organization roles are separate from Platform roles.
- Each Organization Account has exactly one active role.
- `organization_accounts.roleId` is the authoritative role reference.
- The role must belong to the same organization as the Organization Account.
- The role must be active and assignable before it can be assigned.
- The initial role keys are `owner`, `admin`, and `hr`.
- Roles are provisioned for each organization by controlled system logic.
- `organizationId` is required; initial role records are organization-scoped rather than global role templates.
- Custom Organization roles are not included in the initial implementation.
- Multiple roles, direct account-level permission overrides, and role inheritance are not included in the initial implementation.
- Organization administrators must not create or modify Platform roles.
- System role permissions must be managed through controlled application releases or explicitly authorized system administration.
- Role changes must be authorized and audited.
- An Organization Account must not retain an invalid or inactive role.
- Protected Owner assignment, removal, and ownership transfer rules must be enforced by backend services.

### Initial role meanings

**Owner**

- Highest organization-level authority.
- Manages organization-level administration.
- Has protected ownership and transfer operations.
- Cannot gain Platform access through the Organization role.

**Admin**

- Manages organization operations according to the approved permission set.
- Does not automatically receive Platform access.
- Must not bypass protected Owner operations unless explicitly permitted.

**HR**

- Manages permitted HR operations.
- May manage employee information and workflows.
- May review or approve attendance and leave when granted the relevant permissions.
- May access payroll only when explicitly granted the relevant payroll permissions.
- Does not automatically receive every Owner or Admin permission.

The final permission matrix belongs in `doc/02-identity-and-access/authorization-model.md`.

### Indexes

- Unique compound index on `{ organizationId, key }`.
- Index on `{ organizationId, status }`.
- Index on `{ organizationId, isAssignable }`.

## 10. Organization Permissions

### Permission catalogue

The Organization permission catalogue defines the operations that may be granted to Organization roles.

Permission identifiers must be stable and machine-readable.

Examples:

| Permission | Description |
|---|---|
| `organization.view` | View organization information |
| `organization.update` | Update permitted organization information |
| `organization.settings.manage` | Manage organization settings |
| `organization.members.view` | View organization members |
| `organization.members.manage` | Manage organization members |
| `organization.roles.view` | View organization roles |
| `organization.roles.manage` | Manage permitted organization role operations |
| `employees.view` | View employees |
| `employees.create` | Create employees |
| `employees.update` | Update employees |
| `employees.archive` | Archive employees |
| `departments.manage` | Manage departments |
| `designations.manage` | Manage designations |
| `locations.manage` | Manage work locations |
| `attendance.view` | View attendance |
| `attendance.review` | Review attendance |
| `leave.view` | View leave information |
| `leave.approve` | Approve leave requests |
| `payroll.view` | View permitted payroll information |
| `payroll.process` | Process payroll |

This is an initial catalogue, not a complete approved permission matrix.

### Collection: `organization_permissions`

The permission catalogue is shared application-level metadata. It is not an organization-owned collection.

If permissions are stored in MongoDB, the proposed fields are:

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Permission identifier |
| `key` | String | Yes | Stable permission key |
| `module` | String | Yes | Owning module |
| `action` | String | Yes | Permitted operation |
| `description` | String | Yes | Permission description |
| `isSystem` | Boolean | Yes | Whether permission is system-managed |
| `status` | String | Yes | Active or inactive |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### Permission rules

- The application must use one authoritative permission catalogue.
- The initial implementation must not maintain conflicting definitions independently in code and MongoDB.
- If MongoDB is selected as the authoritative catalogue, application code must validate against it.
- If code constants are selected, the collection must not become a second independently editable source of truth.
- Organization roles store permission identifiers, not permission definitions.
- Every role permission identifier must exist in the authoritative catalogue.
- Platform permissions must never be assigned to Organization roles.
- Permission changes must be audited.
- Removing or deactivating a permission must include a compatibility review of existing role definitions and authorization checks.

### Indexes

If the MongoDB catalogue is selected:

- Unique index on `key`.
- Index on `{ module, status }`.

## 11. Organization Account Relationship

### Collection owner: Identity domain

The `organization_accounts` collection is defined in the Identity domain.

The Organization domain requires the following relationship:

| Field | Type | Required | Description |
|---|---|---:|---|
| `organizationId` | ObjectId | Yes | Organization to which the account belongs |
| `roleId` | ObjectId | Yes | Its one active Organization role |

### Rules

- Every Organization Account belongs to exactly one organization.
- Every Organization Account has exactly one active Organization role.
- The role's `organizationId` must equal the account's `organizationId`.
- The role must be active and assignable.
- The account must not receive Employee Account permissions through its Organization role.
- The account must not receive Platform permissions through its Organization role.
- Role changes must update `roleId` through an authorized backend workflow.
- Role changes must create an audit event containing the previous and new role references.
- No `organization_role_assignments` collection is created in the initial implementation.
- Historical role changes are retained in the audit system.

## 12. Relationships

| Parent | Child | Relationship | Constraint |
|---|---|---|---|
| Organization | Organization Settings | One-to-one | One settings document per organization |
| Organization | Organization Accounts | One-to-many | Each account belongs to one organization |
| Organization | Work Locations | One-to-many | Each location belongs to one organization |
| Organization | Departments | One-to-many | Each department belongs to one organization |
| Organization | Designations | One-to-many | Each designation belongs to one organization |
| Organization | Organization Roles | One-to-many | Roles are provisioned per organization |
| Organization | Employee Profiles | One-to-many | Each employee profile belongs to one organization |
| Organization Account | Organization Role | Many-to-one | Each account has exactly one role |
| Department | Department | One-to-many | Optional parent-child hierarchy |
| Department | Designations | One-to-many | Optional designation association |
| Department | Employee Profiles | One-to-many | Employee department reference is optional and same-tenant |
| Designation | Employee Profiles | One-to-many | Employee designation reference is optional and same-tenant |
| Work Location | Employee Profiles | One-to-many | Employee primary location reference is optional and same-tenant |
| Employee Profile | Employee Account | One-to-zero-or-one | Employee Profile may exist without login |

There is no direct Organization Account-to-Employee Profile relationship in the initial identity model.

## 13. Tenant Isolation Requirements

Every organization-owned collection must include `organizationId`.

For every organization-owned query:

1. Resolve the authenticated account.
2. Confirm that it is an Organization Account.
3. Resolve its organization from trusted server-side identity data.
4. Confirm the organization is eligible for the requested operation.
5. Apply the organization scope to the database query.
6. Validate referenced records against the same organization.
7. Enforce the permission required for the requested action.

Do not rely on a frontend-provided `organizationId`.

Do not load an organization-owned record by `_id` alone.

All cross-collection references must be checked for same-tenant ownership, including:

- Organization Settings → Organization.
- Organization Account → Organization.
- Organization Account → Organization Role.
- Department → Parent Department.
- Department → Department Head Employee Profile.
- Designation → Department.
- Employee Profile → Department.
- Employee Profile → Designation.
- Employee Profile → Primary Work Location.
- Employee Account → Employee Profile and Organization.

The backend must validate both the referenced record ID and its tenant ownership.

## 14. Audit Requirements

The following organization actions must be auditable:

- Organization creation.
- Organization status changes.
- Organization profile changes.
- Organization settings changes.
- Work location creation, update, deactivation, and deletion attempts.
- Department creation, update, and deactivation.
- Designation creation, update, and deactivation.
- Role provisioning.
- Role changes.
- Permission catalogue changes.
- Ownership transfer.
- Organization Account membership changes.

Audit records should identify:

- Organization.
- Actor account type.
- Actor account ID.
- Action.
- Target collection and record ID.
- Timestamp.
- Relevant before/after values where appropriate.
- Reason where required.

Sensitive credentials, password hashes, access tokens, refresh tokens, and other secrets must never be included in audit payloads.

Role-change audit events must record the previous and new `roleId`.

Settings audit events should record the settings version and relevant changed fields. Sensitive values must be redacted where necessary.

## 15. Migration from Existing Organization Data

The target Organization domain must be introduced without destroying existing production records.

Before migration, inspect and record:

- Existing organization collection and model.
- Existing organization settings representation.
- Existing location-related configuration.
- Existing employee department and designation fields.
- Existing organization membership records.
- Existing organization roles and moderator permissions.
- Existing schedule and holiday organization references.
- Existing attendance organization references.
- Existing employee-to-location relationships, if any.

### Migration principles

1. Back up production data before migration.
2. Record baseline document counts.
3. Identify missing or invalid organization references.
4. Identify duplicate organization slugs and names.
5. Identify duplicate department and designation values.
6. Preserve existing organization IDs where feasible.
7. Preserve historical attendance and schedule references.
8. Create new structures additively.
9. Backfill organization references before enforcing stricter constraints.
10. Validate every migrated relationship.
11. Roll out tenant-scoped reads and writes carefully.
12. Keep a rollback strategy for each migration stage.
13. Do not remove legacy fields until the new implementation has been verified in production.
14. Do not change historical attendance calculations as part of organization migration.

### Legacy department and designation values

Existing employee records may contain department and designation as text.

Migration must not automatically create duplicate departments or designations from inconsistent text.

First:

- Extract distinct values per organization.
- Normalize whitespace and case for comparison.
- Review duplicate and near-duplicate values.
- Map approved values to target records.
- Preserve original values for audit or rollback.
- Backfill employee references only after mapping is approved.
- Report unresolved values for manual review.

### Legacy organization roles

Existing roles may include:

- Owner.
- Admin.
- Moderator.
- Employee.

The target Organization roles are:

- Owner.
- Admin.
- HR.

Do not automatically map every Moderator to HR without reviewing its current custom permissions.

The migration must:

- Extract existing role assignments and permission sets.
- Compare effective legacy permissions with the target permission catalogue.
- Identify permissions that do not have a target equivalent.
- Map roles only after reviewing effective access.
- Preserve the previous role and permission information in migration records or audit history.
- Identify assignments requiring manual review.
- Ensure each migrated Organization Account receives exactly one valid target `roleId`.

The `employee` membership role must not be converted into an Organization Account role. Employee self-service belongs to the separate Employee Account context.

### Role assignment migration

Because the target model stores one role directly on `organization_accounts.roleId`:

- Do not create `organization_role_assignments`.
- Determine the effective target role for each Organization Account.
- Validate that the target role belongs to the same organization.
- Update `roleId` through an approved migration.
- Preserve legacy role history and mapping information.
- Report accounts with ambiguous or conflicting legacy roles rather than silently choosing a role.

## 16. Index Strategy

The initial index plan is:

| Collection | Index | Purpose |
|---|---|---|
| `organizations` | Unique normalized `slug` | Organization lookup |
| `organizations` | `{ status: 1 }` | Lifecycle filtering |
| `organizations` | `{ createdAt: -1 }` | Organization listing |
| `organization_settings` | Unique `{ organizationId: 1 }` | One settings document per organization |
| `work_locations` | `{ organizationId: 1, status: 1 }` | Tenant location filtering |
| `work_locations` | `{ organizationId: 1, type: 1 }` | Location type filtering |
| `work_locations` | Partial unique `{ organizationId: 1, code: 1 }` | Optional location code uniqueness |
| `departments` | Unique `{ organizationId: 1, normalizedName: 1 }` | Department name uniqueness |
| `departments` | Partial unique `{ organizationId: 1, code: 1 }` | Optional department code uniqueness |
| `departments` | `{ organizationId: 1, parentDepartmentId: 1 }` | Department hierarchy |
| `departments` | `{ organizationId: 1, status: 1 }` | Department filtering |
| `designations` | Unique `{ organizationId: 1, normalizedName: 1 }` | Designation name uniqueness |
| `designations` | Partial unique `{ organizationId: 1, code: 1 }` | Optional designation code uniqueness |
| `designations` | `{ organizationId: 1, departmentId: 1 }` | Department association |
| `designations` | `{ organizationId: 1, status: 1 }` | Designation filtering |
| `organization_roles` | Unique `{ organizationId: 1, key: 1 }` | Role uniqueness |
| `organization_roles` | `{ organizationId: 1, status: 1 }` | Role filtering |
| `organization_permissions` | Unique `{ key: 1 }` | Permission catalogue lookup, if stored in MongoDB |

Employee Profile indexes are defined in the Employee domain schema, but must include tenant-scoped indexes for employee codes and organization references.

### Index implementation rules

- Optional codes must use partial unique indexes or equivalent validation.
- The exact partial filter must match the application's definition of a valid code.
- Normalization must happen before index creation.
- Existing duplicate data must be resolved before unique indexes are built.
- Indexes must be reviewed against actual production data before migration.
- Do not create indexes that enforce a new constraint until the corresponding data audit has passed.

## 17. Decisions and Approval Status

| ID | Decision | Status |
|---|---|---|
| ORG-DEC-001 | One Organization Role per Organization Account | Approved |
| ORG-DEC-002 | Initial roles: Owner, Admin, HR | Approved |
| ORG-DEC-003 | Custom Organization roles in initial release | Not included |
| ORG-DEC-004 | Direct account-level permission overrides | Not included |
| ORG-DEC-005 | Role inheritance | Not included |
| ORG-DEC-006 | Multiple work locations per employee | Pending Scheduling design |
| ORG-DEC-007 | Department hierarchy depth and restrictions | Pending implementation detail |
| ORG-DEC-008 | Whether department/designation codes are mandatory | Pending validation |
| ORG-DEC-009 | Organization-specific role permission customization | Not included in initial release |
| ORG-DEC-010 | Permission catalogue source of truth | Pending implementation decision |
| ORG-DEC-011 | Exact organization lifecycle transitions | Pending lifecycle workflow |
| ORG-DEC-012 | Module-specific settings separation | Pending future complexity review |

The following decisions are already established and must not be reopened as unresolved:

- An Organization Account belongs to one organization only.
- An Organization Account has exactly one Organization role.
- `organization_accounts.roleId` is authoritative.
- Employee Accounts are separate from Organization Accounts.
- Employee Accounts do not receive Organization roles.
- Organization roles do not grant Platform permissions.
- No `organization_role_assignments` collection is used in the initial implementation.

## 18. Approval Criteria

This document is ready for implementation planning when:

- Organization ownership and lifecycle are defined.
- Organization settings are separated from organization identity.
- Work locations are modeled as organization-owned records.
- Departments and designations are modeled independently.
- Organization roles are separate from Platform roles.
- Each Organization Account has one authoritative `roleId`.
- The initial role set is Owner, Admin, and HR.
- Multiple roles and custom roles are excluded from the initial implementation.
- Organization permissions are defined as stable identifiers.
- Same-organization reference constraints are explicit.
- Tenant isolation requirements are explicit.
- Indexes are reviewed against actual production data.
- Migration requirements preserve existing production data and attendance behavior.
- Existing department, designation, location, and role data are included in the migration audit.

**Implementation must not begin until the relevant schema decisions, indexes, migration mappings, and authorization rules are reviewed and approved.**