# Authorization Model

**Product:** Lead Bangladesh HRMS  
**Document:** Identity and Access — Authorization Model  
**Version:** 2.0  
**Status:** Approved authorization principles; implementation details pending  
**Last updated:** 15 December 2026  
**Related documents:**
- `doc/02-identity-and-access/authentication.md`
- `doc/02-identity-and-access/identity-model.md`
- `doc/04-database/README.md`
- `doc/04-database/organization-schema.md`

---

## 1. Purpose

This document defines how Lead Bangladesh HRMS determines what an authenticated account is allowed to access and perform.

Authentication confirms which account is making a request. Authorization determines whether that account may perform the requested operation on the requested resource.

The backend is the final authority for all authorization decisions. Frontend visibility, navigation, and route protection are user-interface controls only. They must never replace backend authorization checks.

Authorization must evaluate all applicable conditions:

- Authenticated account type and account ID.
- Valid session and account status.
- Applicable authorization context.
- Required permission.
- Organization or tenant ownership.
- Resource ownership where applicable.
- Resource lifecycle and business rules.
- Any additional restrictions applicable to the requested operation.

A successful authentication must never be interpreted as unrestricted access.

## 2. Authorization Contexts

The system has three separate authorization contexts:

1. Platform Context.
2. Organization Context.
3. Employee Self-Service Context.

Each authenticated session belongs to exactly one account type and one account ID. The account type determines the authorization context for that session.

Permissions must never be inherited automatically between account types.

### 2.1 Platform Context

Used by authenticated Platform Accounts.

Platform permissions control access to platform-level capabilities, including:

- Managing organizations.
- Managing platform accounts.
- Managing subscription plans and subscriptions.
- Viewing platform-wide reports.
- Managing platform configuration.
- Handling authorized support operations.
- Viewing platform audit records.

Initial Platform roles:

- Owner.
- Admin.
- Support.

Platform permissions must not automatically grant access to an organization's private employee, attendance, leave, payroll, bank, or document records.

Platform authorization is separate from Organization and Employee authorization.

A Platform Account does not become an Organization Account or Employee Account by virtue of its platform role.

### 2.2 Organization Context

Used by authenticated Organization Accounts.

Each Organization Account belongs to exactly one organization. Its permissions apply only within that organization.

Initial Organization roles:

- Owner.
- Admin.
- HR.

Organization permissions may control capabilities such as:

- Managing organization settings.
- Managing organization accounts and membership.
- Creating and managing employee profiles.
- Managing departments and designations.
- Managing work locations.
- Configuring attendance policies.
- Managing schedules and holidays.
- Reviewing and correcting attendance.
- Managing leave policies and leave requests.
- Approving leave requests.
- Managing compensation and payroll.
- Processing and approving payroll.
- Viewing organization reports.
- Managing organization-level roles and permissions.

An Organization Account may exist without an Employee Profile.

An Organization Account does not automatically receive employee self-service access.

An Organization Account belonging to one organization must never access another organization's data through role assignment, permission changes, URL manipulation, or client-supplied identifiers.

The backend must derive the organization context from the authenticated Organization Account. It must not trust a client-provided `organizationId` as proof of tenant membership.

### 2.3 Employee Self-Service Context

Used by authenticated Employee Accounts.

Each Employee Account is linked to exactly one Employee Profile. Each Employee Profile belongs to exactly one organization.

Employee self-service controls access to the authenticated employee's own permitted information and actions.

Examples include:

- Viewing and updating permitted profile information.
- Viewing personal attendance records.
- Submitting leave requests.
- Viewing assigned schedules.
- Viewing permitted payroll information.
- Accessing personal documents.
- Viewing personal notifications.
- Managing permitted account settings.

Employee self-service is a separate authentication and authorization context. It is not a permission mode or administrative role within an Organization Account.

An Employee Account does not automatically receive organization management permissions.

The backend must resolve the Employee Profile through the authenticated Employee Account relationship. It must not accept a client-provided employee ID as proof of ownership.

If a person is both an employee and an HR/Admin user, that person uses a separate Employee Account and Organization Account. Each account is authorized independently.

## 3. Account and Authorization Separation

The system has three separate account types:

| Account type | Login identifier | Authorization context | Resource scope |
|---|---|---|---|
| Platform Account | Email and password | Platform | Platform resources and explicitly authorized platform operations |
| Organization Account | Email and password | Organization | One organization's resources |
| Employee Account | Phone number and password | Employee self-service | The linked Employee Profile and permitted personal resources |

The following rules are mandatory:

- A Platform Account must be authorized using Platform roles and permissions.
- An Organization Account must be authorized using Organization roles and permissions.
- An Employee Account must be authorized using Employee self-service rules.
- An account must never be evaluated as another account type.
- Sharing a real-world person, email address, phone number, or other contact information does not merge account identities.
- Account credentials, sessions, and permissions must remain separate.
- Suspending one account type must not automatically suspend another account type belonging to the same person.
- An Employee Account must not receive Organization permissions because its owner also has an Organization Account.
- An Organization Account must not receive Employee self-service access because its owner also has an Employee Account.

## 4. Authorization Evaluation

Every protected backend operation must perform authorization checks before returning protected data or applying a change.

The backend must evaluate, as applicable:

1. Is the session valid and unexpired?
2. Is the account active and permitted to authenticate?
3. What account type and account ID are authenticated?
4. Which authorization context applies?
5. Does the account have the required permission?
6. Does the requested resource belong to the authenticated organization, if applicable?
7. For Employee Accounts, does the resource belong to the Employee Profile linked to the authenticated account?
8. Is the requested action allowed by the resource's current lifecycle state?
9. Are additional business rules or approval restrictions satisfied?

Authorization must be enforced at the service or equivalent backend business-logic boundary, not only in route middleware.

Route middleware may provide an initial check, but services handling protected resources must not rely solely on frontend controls or caller-supplied identifiers.

### 4.1 Permission Identifiers

Permissions should use stable identifiers rather than display labels.

Examples:

- `employees.view`
- `employees.create`
- `employees.update`
- `employees.deactivate`
- `attendance.view`
- `attendance.review`
- `attendance.correct`
- `schedules.manage`
- `holidays.manage`
- `leave.view`
- `leave.create`
- `leave.approve`
- `payroll.view`
- `payroll.process`
- `payroll.approve`
- `payroll.compensation.manage`
- `documents.view`
- `documents.upload`
- `organization.settings.manage`
- `organization.roles.manage`
- `organization.accounts.manage`

Permission identifiers must belong to a defined authorization context. An Organization permission must not be usable as a Platform permission or Employee permission.

### 4.2 Resource-Level Authorization

Having a permission does not automatically authorize access to every resource.

For example:

- `attendance.view` does not permit an Organization Account to view attendance from another organization.
- `payroll.view` does not permit an Employee Account to view another employee's payroll.
- `employees.update` does not permit an account to update an employee profile belonging to another organization.
- `leave.approve` does not permit an employee to approve their own request unless an explicitly approved business rule permits it.

The backend must validate both the permission and the resource relationship.

## 5. Role-Based Access Control (RBAC)

The system uses Role-Based Access Control within the applicable authorization context.

A role is a named collection of permissions. Assigning a role grants the permissions defined for that role, subject to the account's authorization context and resource scope.

### 5.1 Platform Roles

Initial Platform roles:

- Owner.
- Admin.
- Support.

Platform roles contain Platform permissions only.

The exact permission sets for these roles must be defined in the Platform permission matrix.

### 5.2 Organization Roles

Initial Organization roles:

- Owner.
- Admin.
- HR.

Organization roles contain Organization permissions only.

The exact permission sets for these roles must be defined in the Organization permission matrix.

### 5.3 Employee Self-Service

Employee is an account type and self-service authorization context, not an Organization administrative role.

Employee self-service capabilities are restricted to the Employee Profile associated with the authenticated Employee Account.

An Employee Account must not receive an Organization role.

### 5.4 Role and Permission Assignment Rules

- Roles must belong to their own authorization context.
- Platform roles must not contain Organization permissions.
- Organization roles must not contain Platform permissions.
- Employee self-service must not be implemented by assigning an Organization role to an Employee Account.
- Role assignment must be performed through authorized backend operations.
- The backend must validate that the assigned role belongs to the correct context and organization.
- Role changes must be auditable.
- Removing or changing a role must take effect according to the defined session and authorization-refresh policy.

Custom roles, multiple-role assignments, role inheritance, and direct permission assignments are not approved by this document. They require explicit design decisions before implementation.

Until those decisions are approved, the implementation must not assume that multiple roles or direct permission grants are supported.

## 6. Organization Tenant Isolation

Every organization-owned resource must be scoped to exactly one organization.

Examples include:

- Organization Accounts.
- Employee Profiles.
- Departments.
- Designations.
- Work Locations.
- Attendance Records.
- Attendance Policies.
- Work Schedules.
- Schedule Assignments.
- Holidays.
- Leave Records.
- Compensation Records.
- Payroll Records.
- Payslips.
- Employee Documents.
- Organization Notifications.
- Organization Audit Records.

The backend must derive the organization context from the authenticated account or verified resource relationship.

For Organization Accounts:

- Resolve the organization from the authenticated Organization Account.
- Do not use a request-body or query-string `organizationId` as authorization proof.
- Include the verified organization scope in organization-owned data access.
- Reject cross-organization resource references.

For Employee Accounts:

- Resolve the Employee Profile from the authenticated Employee Account.
- Resolve the organization from that Employee Profile.
- Verify that every requested employee-owned resource belongs to that Employee Profile and organization.

Every reference between organization-owned documents must be validated for matching organization ownership.

A valid ObjectId is not proof that a referenced record belongs to the current organization.

## 7. Employee Self-Service Authorization

Employee self-service access must be restricted to the Employee Profile associated with the authenticated Employee Account.

The backend must resolve the Employee Profile through the authenticated Employee Account relationship.

Examples:

- An employee can view their own attendance records.
- An employee can submit their own leave request.
- An employee can view their own permitted payroll information.
- An employee can access their own permitted documents.
- An employee cannot view another employee's private payroll information.
- An employee cannot change another employee's profile.
- An employee cannot approve their own leave request unless an explicitly approved business rule permits it.

For requests involving employee resources, the backend must verify the relationship between:

- The authenticated Employee Account.
- Its linked Employee Profile.
- The requested resource.
- The organization that owns the resource.

The backend must not accept a client-provided employee ID as proof of ownership.

An Employee Account does not gain additional organization permissions because the same real person also holds an Organization Account.

## 8. Platform Authorization and Support Access

Platform authorization must use Platform Accounts, Platform roles, and Platform permissions.

Platform authorization must remain separate from Organization and Employee authorization.

A Platform Account must not automatically become an Organization Account or Employee Account.

If a person works as both a Platform administrator and an employee in an organization, that person uses separate Platform and Employee Accounts.

If a person works as both a Platform administrator and an organization HR/Admin member, that person uses separate Platform and Organization Accounts.

### 8.1 Platform Support Access to Tenant Data

Platform support access to organization data must not be implied by the Support role alone.

Any approved support access must use a separately defined process with:

- Explicit authorization.
- A defined support purpose.
- A reason recorded before access.
- The minimum required access scope.
- Time-limited access where applicable.
- Audit records identifying the Platform Account, organization, reason, resources accessed, and access period.
- Revocation when the support task is complete or the authorization expires.

The exact support-access workflow and permission set require separate approval before implementation.

## 9. Account Lifecycle and Employment Status

Account status and employment status are separate concepts.

Examples:

- An Employee Profile may remain active as a historical record after employment ends.
- Termination of employment must trigger the approved Employee Account access restriction.
- Suspending an Employee Account must not automatically suspend a separate Organization Account.
- Suspending an Organization Account must not automatically suspend a separate Employee Account.
- Suspending a Platform Account must not automatically suspend accounts held in other contexts.
- Historical attendance, payroll, leave, and employment records must remain preserved according to retention rules.

The backend must evaluate both account status and relevant employment status when deciding whether employee self-service is permitted.

Employment termination must not be implemented by deleting the Employee Profile or its historical business records.

## 10. Session and Authorization Context

Each authenticated session belongs to exactly one account type and account ID.

The account type is explicit and immutable for the lifetime of the session.

Approved session rules:

- Absolute session lifetime: 30 days from login.
- Access-token lifetime: 15 minutes as the recommended implementation value.
- Refresh activity must not extend the 30-day absolute session deadline.
- Refresh-token rotation must preserve the original session deadline.
- A session must not change from one account type to another.
- A session must not change its account ID.
- Revoked or expired sessions must not authorize protected requests.

The backend must not accept a client-supplied account type, account ID, or organization ID as a replacement for verified session identity.

Permission changes must be enforced according to the approved authorization refresh strategy. The implementation must define how role changes, account suspension, and permission revocation affect existing access tokens and sessions.

## 11. Sensitive Data and High-Impact Operations

Some resources and operations require stricter controls than ordinary read or update permissions.

Examples include:

- Salary and compensation data.
- Employee bank account information.
- Tax information.
- Payroll processing and approval.
- Payslip access.
- Employee identity documents.
- Personal contact information.
- Attendance corrections.
- Leave approval.
- Organization ownership and role changes.
- Platform support access to tenant data.

The permission matrix must distinguish sensitive read, create, update, approve, export, and administrative operations where applicable.

High-impact operations should record:

- Authenticated account type and account ID.
- Organization ID, where applicable.
- Target resource.
- Operation performed.
- Previous and new values where appropriate.
- Reason or approval reference where required.
- Timestamp.
- Relevant request or correlation identifier.

Sensitive information must not be exposed through logs or error responses unnecessarily.

## 12. Audit Requirements

Authorization-sensitive actions must be auditable.

At minimum, audit records should identify:

- Actor account type.
- Actor account ID.
- Organization ID where applicable.
- Action or permission-sensitive operation.
- Target resource type and ID.
- Outcome where relevant.
- Timestamp.
- Reason or business justification where required.
- Request or correlation identifier where available.

Audit records must not rely on a client-supplied actor identity.

The backend must derive the actor from the authenticated session.

Audit records must be protected against unauthorized modification or deletion.

## 13. Authentication and Authorization Separation

Authentication establishes:

- Which account type is making the request.
- The account ID.
- Whether the account is valid and active.
- Which authentication context applies.
- Whether the session is valid.
- The organization context when applicable.

The account type must be explicit and immutable within a session.

Authentication does not grant unrestricted access to resources.

Authorization must separately determine:

- Whether the account has the required permission.
- Whether the account belongs to the required organization.
- Whether an Employee Account is accessing its own Employee Profile.
- Whether the account can access the requested resource.
- Whether the requested operation is permitted.
- Whether additional business rules are satisfied.

An Employee Account must never be evaluated as an Organization Account.

An Organization Account must never be evaluated as an Employee Account.

A Platform Account must never inherit Organization or Employee permissions.

Every protected backend operation must enforce authorization independently of frontend route protection.

## 14. API and Backend Enforcement

All protected API routes must use the appropriate authentication context.

The backend must:

- Authenticate the correct account type for the route.
- Reject tokens issued for a different account type.
- Derive account and tenant context from verified authentication data.
- Validate permissions before performing protected operations.
- Validate resource ownership before reading or modifying records.
- Validate all cross-document references against the same organization.
- Prevent mass-assignment of protected fields such as `organizationId`, account type, role assignments, and ownership references.
- Avoid relying on frontend-supplied role names or permission lists.
- Return appropriate unauthorized or forbidden responses without leaking private resource information.

Services must not expose tenant-owned records through unscoped queries.

## 15. Decisions Requiring Separate Approval

The following decisions remain open and must be resolved before detailed authorization implementation.

| ID | Decision | Current position |
|---|---|---|
| AUTHZ-DEC-001 | Single role versus multiple roles per account | Not approved; database draft currently shows a single `roleId` |
| AUTHZ-DEC-002 | Custom Organization roles | Not approved for implementation |
| AUTHZ-DEC-003 | Custom Platform roles | Not approved for implementation |
| AUTHZ-DEC-004 | Direct permission assignment to accounts | Not approved |
| AUTHZ-DEC-005 | Role inheritance | Not approved |
| AUTHZ-DEC-006 | Exact permissions for Owner, Admin, HR, and Support | Requires permission matrices |
| AUTHZ-DEC-007 | Platform Support access workflow | Requires separate limited-access design |
| AUTHZ-DEC-008 | Permission refresh and revocation behavior for active sessions | Requires implementation decision |
| AUTHZ-DEC-009 | Self-approval exceptions for leave or other workflows | Must be defined by business rules |
| AUTHZ-DEC-010 | Sensitive-data export and download permissions | Requires permission matrix |

No unresolved decision should be treated as approved merely because it appears in a draft schema or ERD.

## 16. Architecture Constraints and Approval Criteria

The following constraints are mandatory:

- Platform, Organization, and Employee Accounts are separate account types.
- Each authenticated session belongs to exactly one account type and account ID.
- Platform permissions must never be inherited by Organization or Employee Accounts.
- Organization permissions must never be inherited by Employee Accounts.
- Each Organization Account belongs to one organization only.
- Each Employee Account is linked to exactly one Employee Profile.
- Each Employee Profile belongs to exactly one organization.
- Employee self-service access must be tied to the authenticated Employee Profile.
- Organization permissions must never cross tenant boundaries.
- Employee Accounts cannot access organization administration solely because the same person has an Organization Account.
- Organization Accounts cannot access employee self-service solely because the same person has an Employee Account.
- Roles must represent permission bundles within their own authorization context.
- The backend must enforce permissions and resource ownership independently.
- Platform support access to tenant data requires explicit authorization and auditability.
- Historical business records must be preserved when accounts are suspended or employment ends.
- Unapproved RBAC capabilities must not be implemented by assumption.

This document's authorization principles are approved. The decisions listed in Section 15 remain open and must be resolved before the corresponding features are implemented.

**Next related document:** Permission Matrix and Role Permission Definitions.