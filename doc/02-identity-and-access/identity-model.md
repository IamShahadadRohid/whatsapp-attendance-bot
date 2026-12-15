# Identity Model

**Status:** Approved — three separate account types  
**Version:** 2.0  
**Document:** Identity and Access — Identity Model

## 1. Purpose

This document defines the identity concepts and relationships used by Lead Bangladesh HRMS.

It establishes how the system represents:

- People.
- Platform Accounts.
- Organization Accounts.
- Employee Accounts.
- Employee Profiles.
- Organization access.
- Platform access.
- Authentication sessions.

The identity architecture uses one shared authentication foundation with three separate account types and separate login entry points.

The purpose is to maintain clear security boundaries between platform administration, organization management, and employee self-service.

This document defines the approved conceptual identity architecture. Detailed collection structures are defined in the database documents.

## 2. Core Identity Architecture

### 2.1 Three Separate Account Types

The system has exactly three conceptual account types:

1. **Platform Account**
2. **Organization Account**
3. **Employee Account**

Each account type has its own access scope, login identifier, authorization context, and lifecycle.

| Account type | Login identifier | Access scope |
|---|---|---|
| Platform Account | Email + Password | Platform administration |
| Organization Account | Email + Password | One organization |
| Employee Account | Phone Number + Password | Own employee records |

These are separate identities, not merely different roles assigned to one account.

A shared authentication foundation may implement common credential verification, session handling, password policies, and security services. However, the three account types must remain separate in their identity and authorization boundaries.

### 2.2 Platform Account

A Platform Account represents a user who manages or supports the Lead Bangladesh HRMS platform.

Platform roles:

- Owner.
- Admin.
- Support.

Platform Account characteristics:

- Uses email and password authentication.
- Belongs to the Platform access scope.
- Receives platform-level roles and permissions.
- Does not automatically belong to an organization.
- Does not automatically receive organization-level permissions.
- Must not automatically access organization attendance, employee, leave, or payroll information.

Platform support access to organization data, if permitted in the future, must use an explicitly authorized, limited, reason-recorded, and audited process.

### 2.3 Organization Account

An Organization Account represents a person who manages or operates one organization's HRMS environment.

Organization roles:

- Owner.
- Admin.
- HR.

Organization Account characteristics:

- Uses email and password authentication.
- Belongs to exactly one organization.
- Receives organization-level roles and permissions.
- Cannot switch between organizations.
- Cannot access another organization's private data.
- Does not automatically receive platform permissions.

An Organization Account may be used by an organization owner, administrator, or HR member.

An Organization Account is not an Employee Account.

An Organization Account must not automatically grant access to employee self-service functionality.

### 2.4 Employee Account

An Employee Account represents an employee's login identity for self-service functionality.

Employee Account characteristics:

- Uses phone number and password authentication.
- Is linked to exactly one Employee Profile.
- Belongs to exactly one organization through that Employee Profile.
- Can access only the associated employee's permitted information.
- Does not automatically receive organization management permissions.
- Does not automatically receive platform permissions.

Employee self-service capabilities may include:

- My Profile.
- My Attendance.
- My Leave.
- My Schedule.
- My Payroll.
- My Documents.
- Notifications.
- Account Settings.

The backend must derive the employee identity and organization from the authenticated Employee Account and its verified Employee Profile relationship.

Client-supplied employee or organization identifiers must never be treated as proof of ownership.

## 3. Person and Employee Profile

### 3.1 Person

A Person is a real individual who may have more than one account in the system.

A global Person collection is not required by the current product decision.

The system must not assume that one real person has only one login account.

For example, the same person may have:

- One Platform Account.
- One Organization Account in Company A.
- One Employee Account in Company A.

These accounts remain separate even when they belong to the same real person.

An optional cross-account person-linking capability may be considered in the future. Such a relationship must not automatically combine credentials, sessions, permissions, or access scopes.

### 3.2 Employee Profile

An Employee Profile represents a person's employment identity within one organization.

It contains or references information such as:

- Employee code.
- Personal information.
- Contact information.
- Employment information.
- Department.
- Designation.
- Manager relationship.
- Joining date.
- Work arrangement.
- Assigned work location.
- Employment status.

An Employee Profile:

- Belongs to exactly one organization.
- Represents one person's employment identity within that organization.
- Must not be shared across organizations.
- Must be linked to exactly one Employee Account when employee login is enabled.
- Must not be linked to an Organization Account as its login identity.
- Retains relevant employment history when employment ends.

The Employee Profile and Employee Account are separate records with a controlled relationship.

### 3.3 Employee Account Relationship

The target relationship is:

- One Employee Account belongs to exactly one Employee Profile.
- One Employee Profile has zero or one Employee Account while login is not enabled.
- One Employee Profile can have at most one active Employee Account.
- An Employee Account must resolve to exactly one Employee Profile.

An employee profile may be created before the employee receives login access.

When employee access is enabled, the onboarding workflow creates or activates the Employee Account and associates it with the correct Employee Profile.

Both records must belong to the same organization.

## 4. Organization Membership and Access

An Organization Account belongs to exactly one organization.

The organization association determines its tenant context.

Organization roles:

- Owner.
- Admin.
- HR.

Organization permissions determine the operations the account can perform.

Examples of permission identifiers:

- `employees.view`
- `employees.create`
- `employees.update`
- `attendance.view`
- `attendance.review`
- `leave.view`
- `leave.approve`
- `payroll.view`
- `payroll.process`
- `organization.settings.manage`

Role assignment and permission enforcement are defined in `authorization-model.md`.

An Organization Account must never be assigned a Platform role.

An Employee Account must never be treated as an Organization Account.

## 5. Shared Authentication Foundation

The system uses one shared authentication foundation for common security services.

Shared services may include:

- Password hashing and verification.
- Credential validation.
- Session creation.
- Access-token issuance.
- Refresh-token rotation.
- Session revocation.
- Password change and reset.
- Login rate limiting.
- Authentication auditing.
- Account status validation.

The shared foundation does not mean that all account types share one identity or authorization scope.

Authentication entry points remain separate:

| Login entry point | Account type | Identifier |
|---|---|---|
| Platform Login | Platform Account | Email |
| Organization Login | Organization Account | Email |
| Employee Login | Employee Account | Phone number |

Each login flow must resolve the correct account type and issue a session associated with that account type.

An account authenticated through one entry point must not be silently converted into another account type.

## 6. Session and Token Isolation

Every session belongs to exactly one account.

A session must identify:

- Account type.
- Account ID.
- Session ID.
- Creation time.
- Absolute expiration time.
- Revocation status.
- Relevant security metadata.

The session must preserve its original account type and access scope.

A session must not:

- Switch from Employee to Organization access.
- Switch from Organization to Platform access.
- Change its organization identity.
- Access another employee's records.
- Extend its absolute lifetime through refresh activity.

The approved session policy is:

- Absolute session lifetime: 30 days from login.
- Recommended access-token lifetime: 15 minutes.
- Refresh tokens: cryptographically secure, opaque, and rotated after successful refresh.
- Refresh-token reuse detection must revoke the affected token family or session.
- Logout and security-related account changes must revoke applicable sessions.

Refresh-token storage and rotation must be implemented transaction-safely.

Cookie and deployment settings are documented in `authentication.md`.

## 7. Password Security

The existing password implementation baseline uses:

- `hash-wasm` Argon2id hashing.
- `argon2id` for password hashing.
- `argon2Verify` for password verification.
- Node.js `randomBytes` for cryptographically secure random material.

Each password must have a unique random salt.

The database must store the complete encoded password hash and the parameters required for verification.

Password hashes must never be reused as session tokens or refresh tokens.

Password handling and security parameters must follow the approved authentication specification.

## 8. Account Lifecycle

Each account type has its own account lifecycle.

Possible account statuses include:

- Pending Activation.
- Active.
- Suspended.
- Disabled.

Account status determines whether the account can authenticate.

Account lifecycle operations must be auditable.

Suspending or disabling an account must revoke or invalidate its applicable sessions.

An Employee Account's status is independent of the associated Employee Profile's employment status.

## 9. Employment Lifecycle

An Employee Profile has a separate employment lifecycle.

Possible employment statuses include:

- Active.
- On Leave.
- Suspended.
- Terminated.
- Archived.

Employment termination and Employee Account suspension are different operations.

For example:

- Terminating employment ends the active employment relationship.
- Suspending the Employee Account blocks employee authentication.
- A terminated employee's historical attendance, leave, payroll, and employment records must remain available according to retention and authorization rules.

The termination workflow must determine whether and when the Employee Account is suspended or disabled.

An Organization Account belonging to an HR member is managed through its own account lifecycle and must not be automatically disabled merely because that person has an Employee Account in the same organization.

## 10. Important Identity Scenarios

### Scenario A — Regular Employee

Rahim works at Company A.

- One Employee Account.
- One Employee Profile.
- Employee Account linked to Employee Profile.
- Phone + Password login.
- Access to permitted personal records only.

### Scenario B — Organization HR Who Is Also an Employee

Karim works at Company A as an HR officer and is also an employee.

- One Organization Account using email and password.
- One Employee Account using phone number and password.
- One Employee Profile.
- Employee Account linked to Employee Profile.
- Organization Account receives HR permissions.
- Employee Account receives employee self-service access.

The two accounts have separate credentials, sessions, and authorization contexts.

The accounts must not inherit permissions from one another.

### Scenario C — Employee Working at Two Organizations

Rahim works at Company A and Company B.

Company A:

- One Employee Account.
- One Employee Profile.
- Company A tenant context.

Company B:

- A separate Employee Account.
- A separate Employee Profile.
- Company B tenant context.

The two identities remain isolated.

Neither account can access the other organization's records.

### Scenario D — Platform Administrator and Organization Employee

Hasan is a platform administrator and also works at Company A.

- One Platform Account using email and password.
- One Employee Account using phone number and password.
- One Employee Profile in Company A.

Platform and employee access remain separate.

### Scenario E — Organization Administrator Without an Employee Profile

An organization may have an administrative account that is not represented as an employee.

- One Organization Account.
- No Employee Account.
- No Employee Profile required.

The account receives only its assigned organization permissions.

## 11. Identity Isolation Rules

1. Every authenticated request must resolve to exactly one account type and account identity.
2. Platform Accounts must use the Platform authorization context.
3. Organization Accounts must belong to exactly one organization.
4. Employee Accounts must be linked to exactly one Employee Profile.
5. Employee Profiles must belong to exactly one organization.
6. An Employee Account and its Employee Profile must belong to the same organization.
7. An Organization Account must not be used as an Employee Account.
8. An Employee Account must not be used as an Organization Account.
9. Platform permissions must not be inherited by Organization or Employee Accounts.
10. Organization permissions must not be inherited by Employee Accounts.
11. Employee self-service must be limited to the authenticated employee's permitted resources.
12. Organization data must be scoped using authenticated server-side context.
13. Client-provided organization and employee identifiers must be validated against the authenticated identity.
14. Organization-owned references must be checked for same-tenant ownership.
15. Historical employee records must not be deleted simply because employment ends.
16. Account credentials and sessions must remain separate across account types.
17. Account linking must never automatically grant access or permissions.

## 12. Database Design Implications

The target database design must represent the three account types distinctly.

The initial target collection direction is:

- `platform_accounts`
- `organization_accounts`
- `employee_accounts`
- `employee_profiles`
- `sessions`
- `refresh_tokens`

The final physical collection structures, references, indexes, and migration mappings must be documented in the database design.

The shared authentication foundation may use common services and shared session infrastructure, but every session must retain its account type and account ID.

No global Person collection is required at this stage.

## 13. Existing System Migration Considerations

The existing application contains legacy account and employee models.

Migration must not assume that legacy records map one-to-one to the target account collections.

Before migration:

- Identify all existing platform accounts.
- Identify all existing organization administrators and memberships.
- Identify employee login credentials and profile records.
- Identify duplicate email addresses and phone numbers.
- Identify employees who also have organization administrative access.
- Identify suspended, disabled, and terminated records.
- Identify orphaned or inconsistent account/profile relationships.

Every legacy account must be mapped to the correct target account type through an explicit migration rule.

Production data must be preserved.

Migration must be incremental, auditable, testable, and reversible where technically possible.

## 14. Deferred Implementation Decisions

The following details remain for the database and implementation specifications:

- Exact collection schemas.
- Whether session records use one shared collection or account-type-specific collections.
- Email uniqueness constraints for Organization Accounts.
- Phone number normalization and uniqueness constraints for Employee Accounts.
- Employee Account onboarding and activation flow.
- Account invitation and recovery workflows.
- Exact account status transitions.
- Optional cross-account person linking.
- Legacy account migration mappings.
- Database transaction and deployment requirements.

These decisions must not change the approved three-account architecture without a separately recorded architecture decision.

## 15. Approval Criteria

This document is approved when:

- Three separate account types are defined.
- Platform, Organization, and Employee access scopes are separated.
- Platform and Organization login use email and password.
- Employee login uses phone number and password.
- Organization Accounts belong to one organization.
- Employee Accounts are linked to Employee Profiles.
- Employee Accounts do not automatically grant HR/Admin permissions.
- Organization Accounts do not automatically grant employee self-service access.
- A person who needs both employee and HR/Admin access uses separate accounts.
- Session and credential isolation is established.
- Tenant isolation requirements are explicit.
- Existing data migration is required to preserve production data.