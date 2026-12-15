# Identity Database Schema

**Project:** Lead Bangladesh HRMS  
**Version:** 1.0  
**Status:** Draft — based on approved three-account architecture  
**Database:** MongoDB  
**ODM:** Mongoose

---

## 1. Purpose

This document defines the proposed database schema for identity and authentication.

The system will use three separate account types:

1. Platform Account
2. Organization Account
3. Employee Account

Each account type has its own authentication scope, login identifier, authorization rules, and lifecycle.

The purpose of this separation is to prevent accidental privilege inheritance and maintain clear boundaries between platform administration, organization management, and employee self-service.

## 2. Approved identity architecture

### 2.1 Platform Account

Used by people who manage or support the Lead Bangladesh platform.

Login:
- Email
- Password

Platform roles:
- `owner`
- `admin`
- `support`

A Platform Account does not automatically grant access to organization data.

### 2.2 Organization Account

Used by people who manage an organization.

Login:
- Email
- Password

Organization roles:
- `owner`
- `admin`
- `hr`

Each Organization Account belongs to exactly one organization.

An Organization Account cannot switch between organizations.

An Organization Account does not automatically grant platform access.

### 2.3 Employee Account

Used by employees for self-service.

Login:
- Phone number
- Password

An Employee Account:
- Belongs to exactly one organization.
- Links to exactly one Employee Profile.
- Can access only its own permitted employee records.
- Cannot access organization administration functions.
- Cannot access platform administration functions.

### 2.4 Person with multiple responsibilities

A real person may have more than one account when required.

Example:

A person who works as an HR administrator and is also an employee may have:

- One Organization Account.
- One Employee Account.
- One Employee Profile.

The two accounts have independent credentials, sessions, and permissions.

The system must never infer administrative permissions from an Employee Account.

A future account-linking feature may be considered, but it must not combine authentication identities or automatically transfer permissions.

---

## 3. Collection catalogue

The identity domain will contain these collections:

| Collection | Purpose | Ownership |
|---|---|---|
| `platform_accounts` | Platform login identities | Platform |
| `organization_accounts` | Organization login identities | Organization |
| `employee_accounts` | Employee login identities | Organization |
| `sessions` | Authenticated session records | Shared |
| `refresh_tokens` | Refresh-token rotation and revocation | Shared |
| `password_reset_requests` | Password reset workflows | Shared |
| `account_verification_requests` | Account verification workflows | Shared |

Organization roles and permissions will be maintained through the authorization domain. They must not be confused with account identity.

---

## 4. Common account conventions

All three account collections should follow these conventions:

- MongoDB ObjectId as the primary identifier.
- `createdAt` and `updatedAt` timestamps.
- Explicit account status.
- Password hashes must never be returned by normal queries.
- Password hashes must never appear in logs or API responses.
- Authentication must use the correct account collection for the login entry point.

Recommended account statuses:

| Status | Meaning |
|---|---|
| `pending_activation` | Account created but not activated |
| `active` | Account may authenticate |
| `suspended` | Temporarily blocked from authentication |
| `disabled` | Account disabled |

The exact allowed status transitions will be defined in the authentication workflow.

---

## 5. Platform Accounts

### Collection: `platform_accounts`

**Purpose:** Store platform administration and support login identities.

**Owning module:** Platform Identity

**Ownership:** Platform

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Account identifier |
| `fullName` | String | Yes | Account holder's name |
| `email` | String | Yes | Normalized login email |
| `passwordHash` | String | Yes | Encoded Argon2id password hash |
| `role` | String | Yes | `owner`, `admin`, or `support` |
| `status` | String | Yes | Account status |
| `emailVerifiedAt` | Date | No | Email verification timestamp |
| `lastLoginAt` | Date | No | Most recent successful login |
| `passwordChangedAt` | Date | No | Last password change |
| `tokenVersion` | Number | Yes | Credential/session invalidation version |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### Validation rules

- Email must be trimmed and normalized to lowercase.
- Email must be unique within the platform account collection.
- Password hash must be generated using the approved Argon2id implementation.
- Role must be one of the approved platform roles.
- Suspended and disabled accounts cannot authenticate.
- Platform roles must not be interpreted as organization roles.

### Indexes

| Index | Unique | Purpose |
|---|---:|---|
| `{ email: 1 }` | Yes | Platform login |
| `{ role: 1, status: 1 }` | No | Platform account administration |
| `{ createdAt: -1 }` | No | Newest-first listing |

---

## 6. Organization Accounts

### Collection: `organization_accounts`

**Purpose:** Store organization Owner, Admin, and HR login identities.

**Owning module:** Organization Identity

**Ownership:** Organization

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Account identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `fullName` | String | Yes | Account holder's name |
| `email` | String | Yes | Normalized login email |
| `passwordHash` | String | Yes | Encoded Argon2id password hash |
| `role` | String | Yes | `owner`, `admin`, or `hr` |
| `status` | String | Yes | Account status |
| `emailVerifiedAt` | Date | No | Email verification timestamp |
| `lastLoginAt` | Date | No | Most recent successful login |
| `passwordChangedAt` | Date | No | Last password change |
| `tokenVersion` | Number | Yes | Credential/session invalidation version |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### Validation rules

- Every account must belong to exactly one organization.
- `organizationId` is assigned or validated by the backend.
- The client must not establish its own tenant access by submitting an organization ID.
- Email must be normalized.
- Account role must be one of `owner`, `admin`, or `hr`.
- Organization Account authentication must not grant platform permissions.
- Organization Account authentication must not automatically grant Employee Account permissions.

### Email uniqueness decision

The proposed login design uses email and password without requiring the user to enter an organization identifier.

Therefore, the target design proposes globally unique email addresses across `organization_accounts`.

This is a proposed constraint, not yet a confirmed production-data assumption.

Before applying it:
1. Audit existing organization account emails.
2. Normalize existing email values.
3. Identify duplicate addresses.
4. Resolve duplicates with an approved account migration process.
5. Confirm the login experience and uniqueness policy.

Do not create a production unique index until the duplicate audit passes.

### Indexes

Proposed indexes:

| Index | Unique | Purpose |
|---|---:|---|
| `{ email: 1 }` | Yes, pending audit | Email login |
| `{ organizationId: 1, status: 1 }` | No | Organization account administration |
| `{ organizationId: 1, role: 1 }` | No | Role-based account listing |
| `{ organizationId: 1, createdAt: -1 }` | No | Organization account listing |

---

## 7. Employee Accounts

### Collection: `employee_accounts`

**Purpose:** Store employee self-service login identities separately from employee business profiles.

**Owning module:** Employee Identity

**Ownership:** Organization

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Account identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeId` | ObjectId | Yes | Linked Employee Profile |
| `phoneNumber` | String | Yes | Normalized login phone number |
| `passwordHash` | String | Yes | Encoded Argon2id password hash |
| `status` | String | Yes | Account status |
| `phoneVerifiedAt` | Date | No | Phone verification timestamp |
| `lastLoginAt` | Date | No | Most recent successful login |
| `passwordChangedAt` | Date | No | Last password change |
| `mustChangePassword` | Boolean | Yes | Whether a password change is required |
| `tokenVersion` | Number | Yes | Credential/session invalidation version |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### Relationship rules

- Every Employee Account belongs to exactly one organization.
- Every Employee Account links to exactly one Employee Profile.
- Every Employee Profile may have zero or one Employee Account.
- An Employee Account and its Employee Profile must belong to the same organization.
- An Employee Account cannot link to an Employee Profile in another organization.
- An Employee Account cannot be used as an Organization Account.
- An Employee Account cannot receive Organization Owner, Admin, or HR permissions.

An Employee Profile may exist before its login account is activated. This supports employee onboarding and accounts that have not yet been invited.

### Phone number normalization

Phone numbers must use one consistent international representation.

For Bangladesh, the canonical representation should use the country code, for example:

`+8801XXXXXXXXX`

The normalization and validation implementation must be shared by registration, login, employee creation, and phone verification.

### Phone uniqueness decision

The proposed login design uses phone number and password without requiring an organization identifier.

Therefore, the target design proposes globally unique phone numbers across `employee_accounts`.

This is pending a duplicate audit and confirmation of the intended login experience.

Do not assume all existing employee phone numbers are already normalized or globally unique.

### Indexes

| Index | Unique | Purpose |
|---|---:|---|
| `{ phoneNumber: 1 }` | Yes, pending audit | Employee login |
| `{ employeeId: 1 }` | Yes | One account per Employee Profile |
| `{ organizationId: 1, status: 1 }` | No | Organization employee-account administration |
| `{ organizationId: 1, createdAt: -1 }` | No | Account listing |

The `employeeId` uniqueness constraint must be enforced after validating existing employee account relationships.

---

## 8. Sessions

### Collection: `sessions`

**Purpose:** Track authenticated sessions and enforce the approved session lifetime.

A session belongs to exactly one account type.

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Session identifier |
| `accountType` | String | Yes | `platform`, `organization`, or `employee` |
| `accountId` | ObjectId | Yes | Authenticated account ID |
| `organizationId` | ObjectId | Conditional | Required for organization and employee sessions |
| `refreshTokenFamilyId` | ObjectId | Yes | Refresh token family identifier |
| `createdAt` | Date | Yes | Login/session creation time |
| `absoluteExpiresAt` | Date | Yes | Fixed 30-day expiration |
| `lastUsedAt` | Date | No | Last successful authenticated activity |
| `revokedAt` | Date | No | Revocation timestamp |
| `revocationReason` | String | No | Reason for revocation |
| `ipAddress` | String | No | Login IP, subject to privacy policy |
| `userAgent` | String | No | Client information |

### Session rules

- One session belongs to one account.
- Session account type cannot change.
- Session organization scope cannot change.
- Employee sessions cannot become organization sessions.
- Organization sessions cannot become platform sessions.
- Session expiration is absolute, not sliding.
- Activity and refresh operations must not extend `absoluteExpiresAt`.

### Lifetime

Approved absolute session lifetime:

**30 days from login.**

Recommended access-token lifetime:

**15 minutes.**

Access-token lifetime and session lifetime are separate.

After the 30-day absolute expiration, the user must authenticate again.

---

## 9. Refresh Tokens

### Collection: `refresh_tokens`

**Purpose:** Store refresh-token rotation and reuse-detection information.

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Refresh token record ID |
| `sessionId` | ObjectId | Yes | Parent session |
| `tokenHash` | String | Yes | Hash of opaque refresh token |
| `familyId` | ObjectId | Yes | Token family |
| `issuedAt` | Date | Yes | Issue time |
| `expiresAt` | Date | Yes | Expiration, never beyond session deadline |
| `consumedAt` | Date | No | Successful rotation time |
| `revokedAt` | Date | No | Revocation time |
| `replacedByTokenId` | ObjectId | No | Replacement token record |

### Rules

- Refresh tokens must be cryptographically random opaque values.
- Store only a secure hash of the refresh token.
- Rotate the refresh token on every successful refresh.
- A consumed token must never be accepted again.
- Reuse of a consumed token must trigger refresh-token family/session revocation.
- Refresh token expiration must never exceed the session's absolute expiration.
- Refresh rotation must be atomic or transaction-safe.

---

## 10. Password Reset Requests

### Collection: `password_reset_requests`

**Purpose:** Support secure password reset workflows for all account types.

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Request identifier |
| `accountType` | String | Yes | Platform, organization, or employee |
| `accountId` | ObjectId | Yes | Account being reset |
| `tokenHash` | String | Yes | Hashed one-time reset token |
| `expiresAt` | Date | Yes | Request expiration |
| `usedAt` | Date | No | Successful use timestamp |
| `revokedAt` | Date | No | Revocation timestamp |
| `createdAt` | Date | Yes | Request creation |

Rules:
- Reset tokens are single-use.
- Reset tokens expire.
- Plaintext reset tokens must not be stored.
- Password reset must invalidate existing sessions according to the authentication policy.
- Reset responses must not reveal whether an account exists.

---

## 11. Account Verification Requests

### Collection: `account_verification_requests`

**Purpose:** Track email or phone verification.

### Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Verification request ID |
| `accountType` | String | Yes | Account type |
| `accountId` | ObjectId | Yes | Account identifier |
| `channel` | String | Yes | `email` or `sms` |
| `destination` | String | Yes | Normalized destination |
| `tokenHash` | String | Yes | Hashed verification token or code |
| `expiresAt` | Date | Yes | Expiration |
| `verifiedAt` | Date | No | Verification timestamp |
| `createdAt` | Date | Yes | Creation timestamp |

Rules:
- Verification tokens/codes must expire.
- Verification tokens/codes must be single-use.
- Rate limits must apply to issuance and verification attempts.
- Do not store plaintext verification secrets.

---

## 12. Password hashing standard

The approved implementation baseline is:

- Package: `hash-wasm`
- Algorithm: Argon2id
- Hashing function: `argon2id`
- Verification function: `argon2Verify`
- Cryptographic random material generation: Node.js `randomBytes` from `node:crypto`

Requirements:

1. Generate a unique cryptographically secure salt for every password.
2. Use Argon2id to hash passwords.
3. Store the complete encoded hash and its verification parameters.
4. Benchmark production parameters on the deployment environment.
5. Verify passwords using `argon2Verify`.
6. Rehash after successful login when stored parameters are below the current approved policy.
7. Never store plaintext passwords.
8. Never log passwords, salts, reset tokens, or refresh tokens.
9. Never reuse a password hash as a session or refresh token.

Do not replace the existing `hash-wasm` implementation without a separate approved architecture decision.

---

## 13. Account lifecycle and employee lifecycle

Account status and employment status are separate concepts.

For example:

- An employee may be employed while their Employee Account is still pending activation.
- An employee may leave the organization while their historical Employee Profile remains available for authorized HR and payroll records.
- Disabling an Employee Account must not delete the Employee Profile.
- Suspending an Organization Account must not automatically delete employee business records.
- Platform account suspension must not change organization account statuses.

When employment ends, the employee account should be disabled or revoked according to the approved offboarding workflow. Historical attendance, leave, payroll, and document records must be preserved according to retention policy.

---

## 14. Authorization boundaries

| Account type | Permitted scope | Must not automatically access |
|---|---|---|
| Platform | Platform operations and explicitly authorized support functions | Organization HR data by default |
| Organization | One organization's management functions | Other organizations or platform administration |
| Employee | Own permitted records within one organization | Other employees' records or organization administration |

Every backend request must validate:

1. Authenticated account type.
2. Account status.
3. Session validity.
4. Permission.
5. Organization ownership where applicable.
6. Resource ownership for employee self-service.

The backend must derive tenant context from the authenticated server-side identity. Client-supplied organization IDs must never establish authorization.

---

## 15. Existing-to-target migration mapping

The current source code contains multiple identity-related models. Migration must be performed after production data inspection.

| Existing source | Target | Migration notes |
|---|---|---|
| `admins` | `platform_accounts` or reviewed organization accounts | Inspect each role and actual usage before mapping |
| `platform_users` | `platform_accounts` | Map platform roles and permissions carefully |
| `employees` | `employee_accounts` + `employee_profiles` | Move authentication fields; preserve employee business fields |
| `organization_memberships` | Organization account role/permission relationships | Map member types and roles after reviewing all records |
| Employee `passwordHash` | `employee_accounts.passwordHash` | Preserve valid hashes if compatible; do not expose or reset unnecessarily |
| Employee `tokenVersion` | Account/session invalidation strategy | Preserve or translate invalidation behavior |

Important:

- Do not delete legacy collections during initial migration.
- Do not assume `Admin` and `PlatformUser` represent identical account populations.
- Do not automatically map `moderator` to `hr` without reviewing its custom permissions.
- Do not create duplicate Employee Accounts.
- Preserve employee IDs and references where feasible.
- Attendance records and other historical records must continue to reference the correct Employee Profile.

---

## 16. Required migration checks

Before migration:

1. Count records in each existing identity collection.
2. Identify duplicate emails.
3. Identify duplicate phone numbers.
4. Normalize email and phone values in a dry-run report.
5. Identify employees with missing or invalid password hashes.
6. Identify duplicate or orphaned organization memberships.
7. Identify employees without organization ownership.
8. Verify platform role mappings.
9. Verify organization role and custom permission mappings.
10. Verify all attendance employee references.
11. Confirm whether existing token/session behavior needs invalidation or migration.

Migration must be additive and reversible during the rollout.

---

## 17. Open decisions

The following remain pending:

| Decision | Status |
|---|---|
| Three separate account types | Approved |
| Employee Account linked to one Employee Profile | Approved |
| One Organization per Organization Account | Approved |
| Employee phone + password login | Approved |
| Organization email + password login | Approved |
| Platform email + password login | Approved |
| 30-day absolute session lifetime | Approved |
| 15-minute access token lifetime | Recommended |
| Global uniqueness of organization account email | Pending duplicate audit |
| Global uniqueness of employee account phone | Pending duplicate audit |
| Final platform role migration | Pending source/data audit |
| Legacy Moderator-to-HR mapping | Pending permission audit |
| Exact session and refresh-token transaction implementation | Pending database/deployment review |
| Employee account activation workflow | To be detailed in onboarding design |

---

## 18. Approval criteria

This schema can be finalized when:

- The three account collections are accepted.
- Account-to-organization relationships are accepted.
- Employee Account-to-Employee Profile cardinality is accepted.
- Login identifiers and normalization are accepted.
- Uniqueness policies are validated against production data.
- Session and refresh-token rules are implemented consistently.
- Password hashing follows the approved `hash-wasm` Argon2id standard.
- Authorization boundaries are enforced in backend services.
- Existing identity migration mappings are validated.
- Historical attendance and employee data remain intact.