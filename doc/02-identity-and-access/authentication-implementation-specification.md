# Authentication Implementation Specification

**Product:** Lead Bangladesh HRMS  
**Document:** Authentication Implementation Specification  
**Version:** 1.0  
**Status:** Draft — implementation baseline  
**Scope:** Shared authentication foundation for Platform, Organization, and Employee Accounts

---

## 1. Purpose

This document defines the implementation plan for rebuilding the authentication system of Lead Bangladesh HRMS.

The existing application already supports employee, organization administrator, and platform authentication. The objective is to restructure these implementations into one shared authentication foundation with three separate account types and login entry points.

The new implementation must preserve existing production data and existing attendance functionality.

This is an incremental migration, not a destructive replacement.

## 2. Approved Architecture

### 2.1 Three separate account types

The application will support three distinct account types.

| Account type | Login identifier | Account ownership |
|---|---|---|
| Platform Account | Email + password | Platform |
| Organization Account | Email + password | Exactly one organization |
| Employee Account | Phone number + password | Exactly one Employee Profile |

### 2.2 Identity separation

- Platform Accounts are separate from Organization Accounts.
- Organization Accounts are separate from Employee Accounts.
- Employee Accounts are linked to exactly one Employee Profile.
- An Employee Profile may exist without an Employee Account.
- An Organization Account may exist without an Employee Profile.
- A person who needs both employee and organization administration access must have separate accounts.
- No account receives permissions from another account.
- No automatic cross-account linking or permission inheritance is permitted.

### 2.3 Organization Account role

Each Organization Account has exactly one active Organization role.

Initial roles:

- `owner`
- `admin`
- `hr`

The authoritative role reference is `organization_accounts.roleId`.

The role must belong to the same organization as the account.

The initial implementation will not support:

- Multiple organization roles per account.
- Direct account-level permission overrides.
- Role inheritance.
- Custom organization roles.
- `organization_role_assignments`.

### 2.4 Platform roles

Initial platform roles:

- `owner`
- `admin`
- `support`

Platform role cardinality and the final mapping of legacy platform roles remain subject to a separate decision. Do not assume that the organization one-role rule automatically determines the platform role model.

## 3. Existing Implementation and Migration Baseline

The current source archive contains:

| Existing source | Existing behavior | Target |
|---|---|---|
| `src/modules/auth/admin.model.ts` | Admin accounts stored in `admins` | Organization Accounts |
| `src/modules/auth/auth.service.ts` | Organization and employee login services | Shared authentication services |
| `src/modules/auth/auth.middleware.ts` | Admin and employee JWT middleware | Context-aware authentication middleware |
| `src/modules/employees/employee.model.ts` | Employee profile and login credentials in one document | Employee Profile plus Employee Account |
| `src/modules/organizations/members/organization-membership.model.ts` | Multiple organization memberships and moderator permissions | One Organization Account with one role |
| `src/modules/platform/users/platform-user.model.ts` | Separate platform users | Platform Accounts |
| `src/modules/platform/auth/` | Separate platform login and middleware | Shared authentication foundation with platform entry point |

The current implementation uses the `argon2` package, JWT bearer tokens, and account-level `tokenVersion` revocation.

The approved target uses `hash-wasm` Argon2id for password hashing and verification, plus persistent sessions and rotating refresh tokens.

Existing password hashes must be handled through a verified compatibility and migration strategy. Do not assume that every legacy hash can be verified by the new implementation without testing.

## 4. Target Backend Structure

Create the following new module structure.

```text
src/
  modules/
    identity/
      accounts/
        platform-account.model.ts
        platform-account.types.ts
        organization-account.model.ts
        organization-account.types.ts
        employee-account.model.ts
        employee-account.types.ts

      credentials/
        password.service.ts
        password-policy.ts
        password.types.ts

      sessions/
        session.model.ts
        session.service.ts
        session.types.ts
        refresh-token.service.ts

      authentication/
        authentication.service.ts
        authentication.controller.ts
        authentication.routes.ts
        authentication.schema.ts
        authentication.types.ts

      authorization/
        authorization.service.ts
        authorization.middleware.ts
        permission.registry.ts
        authorization.types.ts

      recovery/
        password-reset.model.ts
        password-reset.service.ts
        password-reset.controller.ts
        password-reset.routes.ts
        password-reset.schema.ts

      audit/
        authentication-audit.service.ts
```

This is the target module structure. Existing modules should not be deleted until their functionality has been migrated, tested, and disconnected safely.

## 5. Account Collections

### 5.1 `platform_accounts`

Fields:

- `_id`
- `fullName`
- `email`
- `normalizedEmail`
- `passwordHash`
- `role`
- `isActive`
- `passwordChangedAt`
- `lastLoginAt`
- `createdAt`
- `updatedAt`

Platform role assignment details must follow the separately approved platform role model.

### 5.2 `organization_accounts`

Fields:

- `_id`
- `organizationId`
- `fullName`
- `email`
- `normalizedEmail`
- `passwordHash`
- `roleId`
- `status`
- `passwordChangedAt`
- `lastLoginAt`
- `createdAt`
- `updatedAt`

Rules:

- One account belongs to exactly one organization.
- `roleId` is required.
- The referenced role must belong to the same organization.
- Only active accounts can authenticate.
- Organization context must be derived from the authenticated account record.
- The client must not be able to select another organization by submitting an organization ID.

### 5.3 `employee_accounts`

Fields:

- `_id`
- `organizationId`
- `employeeProfileId`
- `phoneNumber`
- `normalizedPhoneNumber`
- `passwordHash`
- `status`
- `mustChangePassword`
- `passwordChangedAt`
- `lastLoginAt`
- `createdAt`
- `updatedAt`

Rules:

- One Employee Account belongs to exactly one Employee Profile.
- An Employee Profile can have at most one active Employee Account.
- The Employee Profile and Employee Account must belong to the same organization.
- Employee login must not create an Organization Account.
- Employee Accounts cannot receive organization administration roles.

## 6. Password Security

### 6.1 Approved implementation

Use the existing approved implementation baseline:

```ts
import { randomBytes } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";
```

Requirements:

- Use Argon2id.
- Use `argon2id` for hashing.
- Use `argon2Verify` for verification.
- Generate unique cryptographically secure salt material using `randomBytes`.
- Store the complete encoded password hash and required verification parameters.
- Benchmark and document production Argon2id parameters.
- Support rehashing after successful login when parameters are upgraded.
- Never store plaintext passwords.
- Never log passwords or password hashes.
- Never use password hashes as refresh tokens or session identifiers.

### 6.2 Legacy password compatibility

Existing accounts may contain hashes generated by the current `argon2` implementation.

Before migration:

1. Inspect the actual encoded hash formats.
2. Verify compatibility with the approved `hash-wasm` implementation.
3. Test representative existing hashes.
4. Define a transitional verification strategy for incompatible legacy hashes.
5. Rehash successfully authenticated legacy passwords using the approved implementation.
6. Track accounts requiring password reset if safe verification is impossible.

Do not delete legacy password fields until migration validation is complete.

### 6.3 Password policy

Initial requirements:

- Minimum 8 characters.
- Maximum 128 characters.
- New password must differ from the current password.
- Password change requires verification of the current password, except for authorized reset flows.
- Temporary passwords must require a password change when the account is configured to do so.

Password policy may be strengthened later without changing the identity model.

## 7. Session Architecture

### 7.1 Session lifetime

Approved session rules:

- Absolute session lifetime: 30 days.
- Recommended access-token lifetime: 15 minutes.
- Refresh activity must not extend the absolute 30-day deadline.
- A new login is required after absolute expiration.

### 7.2 Session collection

Create `sessions`.

Fields:

- `_id`
- `accountType`
- `accountId`
- `organizationId` where applicable
- `refreshTokenHash`
- `tokenFamilyId`
- `createdAt`
- `lastUsedAt`
- `expiresAt`
- `revokedAt`
- `revokeReason`
- `replacedBySessionId`
- `userAgent` where available
- `ipAddress` where appropriate and permitted

Account types:

- `platform`
- `organization`
- `employee`

Each session belongs to exactly one account identity.

### 7.3 Refresh token rules

- Generate high-entropy opaque refresh tokens.
- Store only their cryptographic hashes.
- Rotate the refresh token after every successful refresh.
- Never extend the absolute session expiration.
- Detect reuse of a previously rotated token.
- Revoke the affected token family when reuse is detected.
- Perform rotation atomically to prevent concurrent refresh races.

### 7.4 Token transport

Target browser behavior:

- Access token held in application memory.
- Refresh token delivered through a Secure, HttpOnly cookie.
- No persistent access token in `localStorage` or `sessionStorage`.
- Apply appropriate SameSite, cookie domain, path, and CSRF protections.

Final cookie settings must be validated against the actual frontend/backend deployment topology.

## 8. Authentication Flows

### 8.1 Platform login

Input:

- Email
- Password

Process:

1. Normalize email.
2. Find the Platform Account.
3. Verify account status.
4. Verify password.
5. Create a platform session.
6. Issue a short-lived access token.
7. Set the refresh cookie.
8. Return the platform account profile and permitted platform context.

### 8.2 Organization login

Input:

- Email
- Password

Process:

1. Normalize email.
2. Find the Organization Account.
3. Resolve its organization from the database.
4. Verify account and organization status.
5. Verify password.
6. Verify the assigned role belongs to the same organization.
7. Create an organization session.
8. Issue an organization-scoped access token.
9. Set the refresh cookie.
10. Return account, organization, role, and effective permissions.

There is no organization switching.

### 8.3 Employee login

Input:

- Phone number
- Password

Process:

1. Normalize the phone number.
2. Find the Employee Account.
3. Resolve the linked Employee Profile.
4. Verify account, profile, and organization status.
5. Verify the password.
6. Create an employee session.
7. Issue an employee-scoped access token.
8. Set the refresh cookie.
9. Return the employee profile and employee self-service context.

The backend must derive the organization and employee profile from the authenticated account.

## 9. Access Token Claims

Use a minimal, validated token payload.

Common claims:

- `sub`
- `accountType`
- `sessionId`
- `iat`
- `exp`
- `iss`
- `aud`

Organization context may include:

- `organizationId`

Employee context may include:

- `organizationId`
- `employeeProfileId`

The token must not be treated as the final authority for current account status, current permissions, or resource ownership.

The backend must validate the active session and current account state.

Do not trust role, permission, organization, or employee identifiers supplied by the frontend.

## 10. Authorization

Authentication identifies the account. Authorization determines what that account can access.

Authorization must validate:

1. Account type.
2. Account status.
3. Active session.
4. Organization context, where applicable.
5. Current role and permissions.
6. Resource ownership and tenant scope.

Permission examples:

- `employees.view`
- `employees.manage`
- `attendance.view`
- `attendance.review`
- `leave.approve`
- `payroll.process`
- `organization.settings.manage`

Platform and organization permission catalogues must remain separate.

Employee Accounts may access only their own permitted records.

Platform Support access to tenant data, if enabled, must be explicit, reason-recorded, limited, and audited.

## 11. Password Change and Recovery

Support:

- Change current password.
- Forgot password.
- Password reset verification.
- Temporary password workflows where authorized.
- Revoke existing sessions after password reset or password change.
- Record password-related security events.

Recovery mechanisms must be appropriate for each account type.

Do not assume email or SMS delivery infrastructure exists until the current integrations are verified.

Account recovery must not reveal whether an email address or phone number exists.

## 12. Logout and Revocation

Implement:

- Logout current session.
- Logout all sessions.
- Revoke a specific session.
- Revoke all sessions after password change.
- Revoke sessions after password reset.
- Revoke sessions after account suspension or deactivation.
- Revoke sessions after organization membership or account access is removed.

Logout must revoke the persistent session and clear the refresh cookie.

## 13. Proposed API Endpoints

The following are target endpoints. Existing routes must remain available through compatibility adapters during migration.

### Platform

- `POST /platform/auth/login`
- `POST /platform/auth/refresh`
- `POST /platform/auth/logout`
- `POST /platform/auth/logout-all`
- `GET /platform/auth/me`

### Organization

- `POST /organization/auth/login`
- `POST /organization/auth/refresh`
- `POST /organization/auth/logout`
- `POST /organization/auth/logout-all`
- `GET /organization/auth/me`
- `POST /organization/auth/change-password`

### Employee

- `POST /employee/auth/login`
- `POST /employee/auth/refresh`
- `POST /employee/auth/logout`
- `POST /employee/auth/logout-all`
- `GET /employee/auth/me`
- `POST /employee/auth/change-password`

### Shared recovery

- `POST /auth/forgot-password`
- `POST /auth/reset-password`

The exact recovery request payload and verification mechanism must be defined after reviewing existing email/SMS integrations.

## 14. Existing Route Compatibility

Existing routes identified in the source archive include:

- `/auth/login`
- `/auth/me`
- `/auth/logout`
- `/auth/change-password`
- `/auth/employee/login`
- `/auth/employee/me`
- `/auth/employee/logout`
- `/auth/employee/change-password`
- `/platform/auth/login`
- `/platform/auth/me`
- `/platform/auth/logout`

Do not remove these routes immediately.

Use compatibility adapters where needed while the frontend and existing services are migrated.

The existing attendance APIs must continue to receive the correct employee identity and organization context.

## 15. Data Migration

### 15.1 Existing Admin records

Existing collection:

- `admins`

Target:

- `organization_accounts` or `platform_accounts`, according to verified account purpose and membership data.

Do not automatically classify every Admin record as an Organization Account.

### 15.2 Existing Platform User records

Existing collection:

- `platform_users`

Target:

- `platform_accounts`

Preserve account identity, status, credentials, and role information through a verified mapping.

### 15.3 Existing Employee records

Existing collection:

- `employees`

Target:

- `employee_profiles`
- `employee_accounts`

Move authentication fields into Employee Accounts while preserving the Employee Profile and its references.

### 15.4 Existing organization memberships

Existing collection:

- `organization_memberships`

Target:

- `organization_accounts`
- `organization_roles`

The migration must identify accounts with multiple active organizations and resolve them before enforcing the one-organization rule.

Legacy Moderator permissions must be reviewed and mapped deliberately. Do not silently grant or remove permissions.

### 15.5 Migration safety

Before production migration:

1. Back up the database.
2. Record baseline document counts.
3. Audit duplicate emails and phone numbers.
4. Audit duplicate and conflicting memberships.
5. Identify missing or orphaned references.
6. Run a dry-run migration.
7. Validate migrated account counts and relationships.
8. Test login and authorization against migrated records.
9. Roll out gradually.
10. Keep a documented rollback procedure.

Never delete legacy records during the initial migration.

## 16. Index and Uniqueness Requirements

Proposed indexes:

- Platform Account normalized email.
- Organization Account normalized email, subject to duplicate audit and final uniqueness decision.
- Employee Account normalized phone, subject to duplicate audit.
- Unique Employee Account to Employee Profile relationship.
- Organization Account organization and status.
- Session account type and account ID.
- Session token family ID.
- Session expiration and revocation lookups.
- Unique refresh token hash.

All unique indexes must be checked against existing production data before creation.

Do not assume that current Employee email and phone uniqueness constraints can be transferred without checking duplicates and null/missing values.

## 17. Required Tests

### Authentication

- Successful login for all three account types.
- Invalid password.
- Unknown account.
- Inactive account.
- Suspended organization.
- Disabled Employee Profile.
- Missing Employee Account.
- Employee Account/Profile mismatch.

### Session security

- Access token expiration.
- Refresh token rotation.
- Refresh token reuse detection.
- Absolute 30-day expiration.
- Logout current session.
- Logout all sessions.
- Password-change revocation.
- Account suspension revocation.
- Concurrent refresh attempts.

### Authorization

- Organization A cannot access Organization B.
- Employee A cannot access Employee B.
- Employee Account cannot access organization administration.
- Organization Admin cannot access platform administration.
- Platform Support cannot access tenant data without explicit authorization.
- Role changes take effect without relying on stale token permissions.
- Resource references are validated against the authenticated organization.

### Regression

- Existing attendance login.
- Employee attendance check-in.
- Employee attendance check-out.
- Employee attendance history.
- Organization attendance review.
- Existing platform administration.
- Employee profile and account settings.

## 18. Implementation Order

1. Complete the existing authentication audit.
2. Finalize account collection schemas and indexes.
3. Implement password service using the approved `hash-wasm` baseline.
4. Implement persistent sessions and refresh-token rotation.
5. Implement shared authentication services.
6. Implement Platform Authentication.
7. Implement Organization Authentication.
8. Implement Employee Authentication.
9. Implement authorization middleware.
10. Implement password change and recovery.
11. Migrate existing accounts.
12. Connect existing routes and frontend.
13. Run security, migration, and regression tests.
14. Remove legacy authentication code only after verified cutover.

## 19. Decisions and Constraints

### Approved

- Three separate account types.
- Separate login entry points.
- One Organization Account belongs to one organization.
- Employee Account links to one Employee Profile.
- One active Organization role per Organization Account.
- Organization roles: Owner, Admin, HR.
- Platform roles: Owner, Admin, Support.
- 30-day absolute session lifetime.
- Recommended 15-minute access-token lifetime.
- Rotating opaque refresh tokens.
- `hash-wasm` Argon2id password hashing baseline.
- Preserve production data and existing attendance behavior.

### Still requiring verification or a decision

- Platform role cardinality.
- Organization Account email uniqueness after duplicate audit.
- Employee Account phone uniqueness after duplicate audit.
- Legacy password hash compatibility.
- Existing multi-organization Admin account migration.
- Legacy Moderator permission mapping.
- Email/SMS password recovery infrastructure.
- Cookie and CSRF settings for deployment.
- MongoDB transaction support for atomic refresh rotation.
- Final frontend migration strategy.

## 20. Completion Criteria

Authentication is considered migrated only when:

- All three account types authenticate independently.
- Account identities are separated correctly.
- Organization Accounts cannot switch organizations.
- Employee Accounts are restricted to their own Employee Profiles.
- Sessions follow the absolute expiration and refresh rotation rules.
- Passwords use the approved Argon2id implementation.
- Authorization checks current permissions and tenant ownership.
- Existing attendance behavior remains functional.
- Existing production data is preserved.
- Migration and rollback procedures are tested.
- Security and regression tests pass.

---

**Implementation status:** Specification prepared. No production database migration or source-code modification is implied by this document.