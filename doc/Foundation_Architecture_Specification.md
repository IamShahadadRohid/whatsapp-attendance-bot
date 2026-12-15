# Lead Bangladesh HRMS
# Foundation Architecture Specification v1

**Status:** Approved architecture — ready for database design
**Version:** 1.0  
**Scope:** Foundation architecture, identity, authentication, sessions, authorization, tenant isolation, migration, and implementation gates.  
**Product direction:** HRMS + Payroll + Attendance

---

## 1. Purpose and architectural direction

This specification defines the target foundation for evolving the existing multi-tenant attendance SaaS into Lead Bangladesh HRMS. The foundation must be established before introducing the new Leave, Payroll, and other HR modules.

The target is not a wholesale rewrite. Preserve existing production data and working business behavior, reuse sound implementation, and refactor or replace components only where the target architecture requires it.

### 1.1 Core decisions

| Area | Decision |
|---|---|
| Authentication architecture | One shared core authentication service and security policy, with three distinct login entry points and account scopes |
| Platform login | Email + password only |
| Organization-member login | Email + password only |
| Employee login | Phone number + password only |
| Organization membership | Each organization-member account belongs to one organization only; no organization switching or multi-organization membership |
| Employee identity | Employee account is separate from organization-member account and linked to one employee profile in one organization |
| Authorization | Central authorization engine with separate Platform, Organization, and Employee self-service contexts |
| Session lifetime | 30 days absolute from login; activity and refresh must never extend this deadline |
| Access token | Short-lived, recommended 15 minutes |
| Refresh token | Opaque, cryptographically random, rotated on every successful refresh, stored hashed server-side |
| Password hashing | Argon2id using the existing `hash-wasm` implementation (`argon2id` and `argon2Verify`) with cryptographically secure random material from Node.js `randomBytes` |
| Migration | Incremental, backward-compatible where practical, preserving existing production data |

### 1.2 Three application access areas

1. **Platform:** SaaS operator administration and support.
2. **Organization:** Organization owner/admin/HR operational access.
3. **Employee:** Employee self-service access to the employee's own permitted information and actions.

The Employee area is a distinct login/account scope. It is not an organization-member role and does not share the organization-member login identifier.

---

## 2. Target system architecture

### 2.1 Shared authentication foundation

Build one reusable authentication core responsible for:

- Credential verification and password hashing.
- Account status validation.
- Access-token issuance and verification.
- Session creation, lookup, rotation, and revocation.
- Refresh-token generation, hashing, rotation, and reuse detection.
- Login throttling and authentication event logging.
- Password change and recovery primitives.
- Consistent authentication errors and security policy.

The shared core must accept an explicit account scope and call the appropriate account repository. It must not infer the scope from a user-supplied role or trust the frontend to declare the account type.

### 2.2 Distinct login entry points

| Login entry | Account namespace | Identifier | Password | Resulting context |
|---|---|---|---|---|
| Platform login | Platform accounts | Normalized email | Yes | `platform` |
| Organization login | Organization-member accounts | Normalized email | Yes | `organization` |
| Employee login | Employee accounts | Normalized international phone | Yes | `employee` |

The three endpoints may share implementation services, but must use separate account lookup rules and scope validation. A successful login in one scope must not authenticate the same browser/session in another scope.

### 2.3 Account-scope separation

Use three logical account scopes:

- `platform_account`
- `organization_account`
- `employee_account`

This does not require three entirely separate authentication engines. It does require the database and token/session layer to preserve the scope boundary explicitly.

An organization-member account is not an employee login account. An employee profile is linked to an employee account. If an employee is also granted organization administration responsibilities, the product must use an explicitly approved account-linking/delegation design; it must not silently turn the phone-login employee account into an email-login organization-member account or mix the two credentials.

A person who needs both platform and organization access uses separate accounts in those scopes. No cross-scope role inheritance is permitted.

---

## 3. Identity and relationship model

### 3.1 Platform account

Represents a person authorized to operate or support the SaaS platform.

Minimum conceptual fields:

- Account ID.
- Full name.
- Normalized email and email verification status.
- Password hash.
- Platform role assignment(s).
- Account status.
- Security/version fields needed for credential invalidation.
- Created/updated timestamps.

Platform account email must be unique within the platform-account namespace.

### 3.2 Organization-member account

Represents an owner, administrator, or HR member who accesses organization administration.

Minimum conceptual fields:

- Account ID.
- Organization ID (required; exactly one organization).
- Full name.
- Normalized email and email verification status.
- Password hash.
- Organization role assignment(s) and any approved custom permissions.
- Account status.
- Security/version fields.
- Created/updated timestamps.

An organization-member account belongs to exactly one organization. The account cannot select or switch to another organization. The backend derives its organization context from the authenticated account and verifies that the organization is active.

Organization-member email uniqueness must be enforced for the intended account namespace. The final index strategy must be confirmed against existing production duplicates before migration.

### 3.3 Employee account and employee profile

An employee account authenticates with a phone number and password. It is linked to exactly one Employee Profile, and that profile belongs to exactly one organization.

Employee account responsibilities:

- Normalized international phone number.
- Phone verification status.
- Password hash.
- Account status.
- Security/version fields.
- Employee profile reference.

Employee profile responsibilities remain employment-focused: employee code, personal details, employment information, department/designation, manager, joining date, work arrangement, assigned work location, and employment status.

The employee account and employee profile must have matching organization ownership. The same employee profile must not be linked to more than one employee account.

Employee phone number is the employee login identifier. It must be globally unique across employee accounts, subject to a pre-migration duplicate audit. Store it in normalized international format, including country code. Phone-number changes require verification of the new number before committing the change.

Employee email, if collected, is a contact field and is not an employee login identifier.

### 3.4 No multi-organization membership for now

An organization-member account may belong to one organization only. An employee profile/account also belongs to one organization only. There is no organization picker, organization switching, or shared organization-member account across tenants in this version.

The existing source contains a helper that can return multiple organizations for an admin account. The target behavior is stricter. During migration, identify accounts with more than one active organization membership and resolve them explicitly before enforcing the one-organization constraint. Do not silently discard memberships.

### 3.5 Conceptual relationships

| Relationship | Cardinality | Constraint |
|---|---|---|
| Organization → Organization-member accounts | 1 to many | Each account references exactly one organization |
| Organization → Employee profiles | 1 to many | Each profile references exactly one organization |
| Employee account → Employee profile | 1 to 1 | Employee login account has exactly one profile |
| Employee profile → Employee account | 1 to 1 | No profile sharing or orphaned active login |
| Account → Sessions | 1 to many | Sessions are scoped to one account and one account type |
| Session → Refresh-token family | 1 to 1 family | Rotated tokens belong to one session family |

---

## 4. Authentication flows

### 4.1 Platform login

1. Accept email and password at the platform login endpoint.
2. Normalize email and find the platform account only.
3. Verify password using Argon2id.
4. Confirm account is active and not restricted.
5. Create a platform-scoped session with a fixed 30-day absolute expiry.
6. Issue a 15-minute access token and a refresh token.
7. Record a successful authentication event without logging credentials or raw tokens.

### 4.2 Organization-member login

1. Accept email and password at the organization login endpoint.
2. Resolve the organization context through the configured organization login URL/slug or explicit organization identifier. This value is a lookup hint, not authorization proof.
3. Find the organization-member account using normalized email and the resolved organization context.
4. Verify password using Argon2id.
5. Confirm account and organization are active.
6. Confirm the account is associated with exactly that organization.
7. Create an organization-scoped session bound to that organization and account.
8. Issue the access token and refresh token.

Organization-member login must not look up employee accounts and must not accept phone number as a login identifier.

### 4.3 Employee login

1. Accept phone number and password at the employee login endpoint.
2. Normalize phone number to the agreed international format.
3. Find the employee account using phone number only.
4. Verify password using Argon2id.
5. Confirm employee account, linked employee profile, employment/account status, and organization are valid and active.
6. Confirm the employee account and profile belong to the same organization.
7. Create an employee-scoped session bound to that employee account, employee profile, and organization.
8. Issue the access token and refresh token.

Employee login must not accept email as a substitute identifier.

### 4.4 Generic failure responses

Public login and recovery responses must not disclose whether an account, email, phone number, or organization exists. Use consistent failure messages and avoid timing differences that unnecessarily reveal account existence.

---

## 5. Session, access-token, and refresh-token model

### 5.1 Fixed 30-day absolute session lifetime

**Approved requirement:** A session expires 30 days after successful login, regardless of user activity.

- `createdAt` is set at login.
- `absoluteExpiresAt = createdAt + 30 days`.
- Refreshing the session must not modify `absoluteExpiresAt`.
- User activity must not extend the absolute expiry.
- At or after the expiry timestamp, refresh is rejected and the session is revoked/expired.
- The user must authenticate again to create a new session.

The 30-day duration is an absolute maximum, not a sliding window. A separate shorter idle timeout is not currently specified and remains an optional future policy decision.

### 5.2 Access token

Recommended access-token lifetime: **15 minutes**.

Required claims should be minimal and include:

- `sub`: account identifier.
- `sid`: session identifier.
- `scope`: `platform`, `organization`, or `employee`.
- `organizationId`: required for organization and employee scopes.
- `employeeId`: required for employee scope where needed by API authorization.
- `iat`, `exp`, `iss`, `aud`, and a unique token identifier (`jti`).

Do not include passwords, raw refresh tokens, sensitive personal data, or a long-lived authoritative permission snapshot. Roles and permissions must be checked against current server-side state or a safely invalidated cache.

Validate signature, issuer, audience, expiry, token identifier/session status, account status, and expected scope on protected requests. An organization token must never satisfy platform middleware, and an employee token must never satisfy organization-member middleware.

### 5.3 Refresh token

- Generate a high-entropy cryptographically secure opaque random token.
- Send it only through a Secure, HttpOnly cookie in browser clients.
- Store only a cryptographic hash of the token server-side.
- Bind it to one session, account, and scope.
- Rotate it on every successful refresh.
- Never extend the session's 30-day absolute expiry.
- Never log the raw token.

### 5.4 Refresh flow and reuse detection

1. Read the refresh token from the expected cookie.
2. Hash and locate the matching active token record.
3. Verify the session is active, account is active, scope is correct, and current time is before `absoluteExpiresAt`.
4. Atomically consume/revoke the presented refresh token and create its successor.
5. Issue a new short-lived access token and set the new refresh cookie.
6. Preserve the original session ID and absolute expiry.

If a previously rotated token is presented again, treat it as probable token theft/replay: revoke the affected token family/session, clear the cookie, record a security event, and require a fresh login. Rotation must use atomic/transaction-safe updates to prevent concurrent refresh requests from both succeeding.

### 5.5 Session record

Proposed logical fields:

| Field | Purpose |
|---|---|
| `_id` | Session identifier |
| `accountId` | Authenticated account ID |
| `accountType` | Platform, organization-member, or employee |
| `organizationId` | Required for organization-member and employee sessions |
| `employeeId` | Required for employee sessions |
| `refreshTokenHash` or token-family reference | Server-side refresh verification |
| `createdAt` | Login time; immutable |
| `absoluteExpiresAt` | Immutable 30-day deadline |
| `lastRefreshedAt` | Operational/security telemetry only; does not extend expiry |
| `revokedAt` | Revocation timestamp, nullable |
| `revocationReason` | Logout, password reset, admin action, reuse detection, expiry, etc. |
| `deviceLabel` | Optional user-friendly device metadata |
| `ipMetadata` / `userAgent` | Optional, minimized security metadata |

A separate refresh-token table/collection may be used if needed for token-family history and reuse detection. Final physical schema and indexes must be defined during database design.

### 5.6 Browser storage and cookie protections

- Refresh token: Secure + HttpOnly cookie.
- Access token: application memory; do not persist in `localStorage` or `sessionStorage`.
- Use HTTPS in production.
- Set an appropriate `SameSite` policy and narrow cookie `Path`/`Domain` scope.
- Apply CSRF protection for cookie-authenticated refresh/logout endpoints and any other cookie-authenticated mutation.
- Configure CORS with explicit trusted origins and credentials only where required; never use wildcard origins with credentials.
- Cookie settings must be validated against actual frontend/backend hostnames and deployment topology.

### 5.7 Logout and revocation

- Current-device logout revokes the current session and clears its refresh cookie.
- Logout-all revokes all active sessions for that account.
- Password reset/change revokes all sessions by default, including the current session unless a separately approved flow explicitly retains it.
- Account suspension/disablement revokes all sessions.
- Organization membership removal or account deactivation revokes relevant sessions.
- Platform/organization administrators may revoke sessions only within their delegated authority; all such actions are audited.
- Short-lived access tokens may remain usable until expiry unless immediate denylisting/session checks are applied. Protected routes should validate session status where immediate revocation is required.

---

## 6. Authorization architecture

### 6.1 Central authorization engine, separate contexts

Use one central authorization service/policy interface, but evaluate permissions in strictly separate namespaces:

- `platform` context: platform account, platform roles, platform permissions.
- `organization` context: organization-member account, one organization, organization roles, organization permissions.
- `employee` context: employee account, linked employee profile, self-service permissions and ownership checks.

A role name in one context has no meaning in another context. Platform `Admin` is not organization `Admin`.

### 6.2 Initial role structure

| Context | Initial roles |
|---|---|
| Platform | Owner, Admin, Support |
| Organization | Owner, Admin, HR |
| Employee | Employee self-service |

The Employee role is not a substitute for an organization-member role. Organization-member accounts use email; employee accounts use phone.

### 6.3 Permission model

Use permission identifiers following `module.resource.action`, for example:

- `employees.view`, `employees.create`, `employees.update`
- `attendance.view`, `attendance.review`, `attendance.correct`
- `leave.view`, `leave.request`, `leave.approve`
- `payroll.view`, `payroll.process`, `payroll.approve`
- `organization.settings.view`, `organization.settings.update`
- `organization.members.manage`
- `platform.organizations.view`, `platform.organizations.manage`

The complete permission catalogue and role-permission matrix are separate deliverables. Deny by default. Grant only the permissions required for the assigned responsibility. Role assignment must not let an actor grant permissions beyond their own delegation authority.

### 6.4 Authorization decision sequence

For every protected backend operation:

1. Verify access token and session.
2. Verify account status and expected scope.
3. Resolve current role and effective permissions.
4. Check the required permission.
5. Derive tenant context from authenticated server-side identity.
6. Verify resource ownership and organization match.
7. Apply business rules and separation-of-duty constraints.
8. Deny by default if any check fails.
9. Audit sensitive actions.

Client-provided organization IDs, role labels, permissions, and frontend route guards are never proof of authorization.

### 6.5 Tenant isolation

- Every organization-owned record must carry an organization reference or be reachable through a verified organization-owned parent.
- Queries and writes must be scoped by the authenticated organization context.
- Validate organization ownership for every related reference (employee, attendance, schedule, leave, payroll, document, department, designation, location).
- Employee self-service must derive the employee ID from the authenticated employee account, not from a client-supplied employee ID.
- Cross-tenant references must be rejected.
- Platform access does not automatically grant tenant-data access. Any approved support access must be explicit, time-bounded where appropriate, reason-recorded, and audited.

---

## 7. Account lifecycle and authentication security

### 7.1 Password policy

The existing project uses the following password-hashing implementation:

```ts
import { randomBytes } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";
```

This implementation is the approved baseline for the HRMS foundation. Do not replace the hashing library without an explicit architectural decision.

Requirements:

- Use Argon2id for password hashing.
- Use `argon2Verify` to verify passwords against stored hashes.
- Use cryptographically secure random material from Node.js `randomBytes` where required by the hashing implementation.
- Generate a unique random salt for every password.
- Store the complete encoded password hash and the parameters required for verification.
- Define and benchmark Argon2id parameters in the production environment.
- Support password rehashing after successful authentication when hashing parameters need upgrading.
- Never store plaintext passwords.
- Never log passwords or password hashes.
- Never reuse password hashes as access tokens, refresh tokens, or other authentication secrets.
- Password changes and resets must follow the session-revocation policy defined in Section 5.7.

Password requirements:

- Recommended minimum length: 12 characters.
- Allow long passphrases and spaces.
- Do not impose arbitrary character-class composition rules.
- Do not truncate passwords.
- Reject known compromised/common passwords where a suitable service or list is available.
- Never send permanent passwords through email or SMS.

### 7.2 Activation and contact verification

- Platform accounts are provisioned by authorized platform workflows.
- Organization-member accounts are provisioned by authorized platform/organization workflows.
- Employee accounts are created through employee onboarding and linked to the employee profile.
- Activation and recovery tokens/OTPs must be high entropy, single-use, short-lived, rate-limited, and stored hashed where applicable.
- Verify email for platform and organization-member login accounts.
- Verify phone number before enabling employee login and whenever the employee changes their login phone.
- Exact email/SMS/OTP provider and delivery policy are implementation decisions, not assumed existing capabilities.

### 7.3 Password recovery and changes

- Platform recovery uses verified platform email.
- Organization-member recovery uses verified organization-member email.
- Employee recovery uses verified phone/OTP or another explicitly approved secure method; employee email is not a login identifier.
- Public recovery responses must be generic.
- Reset tokens/OTPs are single-use and expire.
- Successful password reset/change revokes active sessions and triggers a security notification through a verified channel.

### 7.4 Rate limiting and abuse detection

Apply independent rate limits and abuse controls to login, refresh, logout-all, password change, password reset, activation, OTP verification, and OTP resend. Consider account identifier, scope, organization context, IP, and request behavior. Use progressive delay or temporary throttling; avoid permanent account lockout solely due to attacker-generated failed attempts.

### 7.5 Audit events

Record at minimum:

- Login success and failure.
- Refresh success and failure.
- Refresh-token reuse detection.
- Logout and logout-all.
- Session revocation/expiry.
- Password change/reset.
- Account activation, suspension, and disablement.
- Role/permission assignment and change.
- Organization membership changes.

Audit entries should include actor/account, account scope, organization where applicable, event, timestamp, outcome, and relevant session ID. Never record passwords, OTP values, access tokens, or raw refresh tokens.

---

## 8. Existing implementation assessment and migration implications

This section records observations from the supplied `src.zip` source snapshot and project overview. It is a static source inspection, not a build, test, or production database audit.

### 8.1 Existing foundations observed

- Node.js/Express/TypeScript backend with MongoDB/Mongoose.
- Existing `AdminModel` in the `admins` collection with unique email, Argon2-compatible password hash, role, active flag, and `tokenVersion`.
- Existing `EmployeeModel` in the `employees` collection with organization ID, unique phone number, official email, optional password hash, active flag, and `tokenVersion`.
- Existing login service has separate `loginAdmin` and `loginEmployee` flows.
- Existing access tokens are JWTs signed with the configured JWT secret and have issuer/audience/expiry settings.
- Existing auth middleware validates token type, account status, and token version.
- Existing organization membership lookup for admin accounts can return multiple organization memberships.
- Existing project overview documents browser token keys including `attendance_admin_token` and `attendance_employee_token`; these are legacy implementation details, not the target storage design.

### 8.2 Gaps to address

- No persistent refresh-session model was identified in the inspected auth model/service files.
- Existing access-token authentication relies on account `tokenVersion`; it does not by itself provide device/session-level revocation.
- Existing browser token storage approach must be migrated to in-memory access token and HttpOnly refresh cookie, subject to deployment validation.
- Existing organization-member account/membership structure must be reviewed and constrained to one organization per account for the target version.
- Employee login currently queries the Employee collection directly; the target should formalize employee account credentials/session lifecycle without breaking employee profile and attendance relationships.
- The current platform role values in the inspected source (`super_admin`, `manager`) differ from the target product role vocabulary (Owner, Admin, Support). A deliberate role/permission migration is required; do not rename blindly.
- The source snapshot does not include package manifests, lockfiles, or tests, so no compile/typecheck/test/runtime validation was performed.

### 8.3 Migration principles

1. Preserve all organizations, employees, attendance, schedules, holidays, and historical records.
2. Do not drop or rename existing account fields until data mapping and verification are complete.
3. Audit duplicate/missing emails, phone numbers, password hashes, account status, and organization memberships before adding constraints.
4. Identify any admin account with multiple active organization memberships; resolve by explicit business decision. If needed, create separate organization-member accounts and migrate membership/permissions without losing audit history.
5. Preserve employee phone-based login; add verification and session controls without forcing an unsafe bulk password reset.
6. Keep current access-token validation operational during a staged transition, while introducing new session-bound tokens behind controlled rollout.
7. Use dual-read/compatibility paths only temporarily, with telemetry and a retirement date.
8. Backfill session/account references only where reliable; do not fabricate sessions for legacy tokens.
9. Revoke legacy tokens at a planned cutover or enforce token-version invalidation after users have a safe re-authentication path.
10. Run pre/post migration counts, referential-integrity checks, sample-based verification, and security regression tests.
11. Prepare a tested backup and rollback procedure for every production migration.

### 8.4 Suggested migration phases

**Phase A — Inventory and baseline**
- Inventory account collections, organization memberships, employee account fields, indexes, current JWT configuration, and frontend storage behavior.
- Export counts and detect duplicate identifiers, orphan memberships, employee/profile mismatches, and inactive accounts with active memberships.
- Capture baseline login and attendance regression tests.

**Phase B — Additive schema**
- Introduce session and refresh-token persistence.
- Add explicit account scope/session references and required indexes.
- Add normalized/verified login identifier fields only after duplicate analysis.
- Keep legacy fields and endpoints functioning.

**Phase C — Shared authentication services**
- Implement shared credential/session/token primitives.
- Keep three distinct login endpoints and lookup repositories.
- Introduce refresh rotation, absolute expiry, revocation, CSRF protection, and security audit events.

**Phase D — Authorization consolidation**
- Introduce central policy evaluation and explicit context middleware.
- Separate platform and organization permission namespaces.
- Add employee self-ownership enforcement.
- Enforce single-organization account constraint after resolving multi-membership data.

**Phase E — Frontend transition**
- Migrate each app area to short-lived in-memory access tokens and scope-specific HttpOnly refresh cookies.
- Add refresh retry coordination to avoid concurrent refresh races.
- Remove legacy localStorage/sessionStorage tokens after verified cutover.

**Phase F — Cutover and cleanup**
- Revoke legacy token versions as planned.
- Remove compatibility code only after monitoring confirms no active dependency.
- Verify session expiration, logout, logout-all, password reset, account suspension, and refresh replay handling.

---

## 9. Required tests and acceptance criteria

### 9.1 Authentication tests

- Platform login accepts email only and cannot authenticate an organization-member or employee account.
- Organization login accepts email only and resolves exactly one organization.
- Employee login accepts phone only and cannot authenticate with email.
- Same email may exist in different account scopes only where the final uniqueness policy explicitly permits it; it must never cause cross-scope authentication.
- Invalid login/recovery responses do not disclose account existence.
- Inactive, suspended, disabled, or pending accounts cannot log in or refresh.
- Password hashes are never returned or logged.

### 9.2 Session tests

- Access token expires at its configured short lifetime.
- Refresh rotates the token and invalidates the prior token.
- Reuse of an old refresh token revokes the affected session/token family.
- Refresh does not change `createdAt` or `absoluteExpiresAt`.
- Session is rejected at 30 days after login even if refreshed continuously.
- Logout revokes the current session.
- Logout-all revokes all account sessions.
- Password reset/change and account suspension revoke sessions.
- Concurrent refresh requests cannot both rotate the same token successfully.
- CSRF, CORS, cookie, and token-scope protections are tested against actual deployed origins.

### 9.3 Authorization and tenant tests

- Platform tokens cannot access organization routes.
- Organization tokens cannot access platform routes.
- Employee tokens cannot access organization administration routes without a separate approved organization-member identity.
- Organization A cannot read or mutate Organization B resources by changing request IDs.
- Employee A cannot access Employee B private attendance, leave, payroll, or documents.
- Permission checks and resource ownership checks are independently enforced.
- A role/permission change takes effect without waiting for a long-lived token to expire.

### 9.4 Foundation completion gate

The foundation is ready for implementation rollout only when:

- Identity/account boundaries are approved.
- Login identifiers and uniqueness rules are approved and data-audited.
- Session schema and indexes are approved.
- 30-day absolute expiry and refresh rotation are implemented and tested.
- Authorization context separation and tenant isolation tests pass.
- Role migration mapping is reviewed.
- API compatibility and frontend cutover plans are approved.
- Backup, rollback, monitoring, and operational runbooks exist.

---

## 10. Decisions still requiring technical confirmation

These do not block the architectural direction, but must be settled before production implementation:

1. Exact organization login URL/tenant resolution mechanism.
2. Whether organization-member emails are globally unique across all organizations or unique only within an organization. The current source account model and the no-multi-organization decision must be reconciled with existing records before selecting the final index.
3. Whether an individual who is both an employee and an HR/Admin member receives two separate accounts (recommended for preserving the distinct login identifiers) and how the records are linked for audit purposes.
4. Exact cookie names, domain, path, SameSite policy, and CSRF mechanism based on deployment origins.
5. Whether a shorter idle timeout should supplement the fixed 30-day absolute expiry.
6. Whether privileged accounts require MFA in the initial release.
7. SMS/OTP and email delivery providers and their operational limits.
8. Final physical schema: separate account collections versus a shared account collection with strict `accountType` and scoped unique indexes.
9. Final platform role mapping from existing `super_admin`/`manager` values to Owner/Admin/Support, including permission review.
10. Final mapping of existing organization `moderator` permissions into the target HR role without privilege escalation or loss of required access.

---

## 11. Source references and limitations

This specification uses the supplied project overview and source archive as the baseline. The project overview documents the existing multi-tenant requirements, platform/organization separation, employee self-access restrictions, JWT, Argon2, MongoDB/Mongoose, and the existing attendance system. The inspected source files include `src/modules/auth/admin.model.ts`, `src/modules/auth/auth.service.ts`, `src/common/middleware/auth.middleware.ts`, and `src/modules/employees/employee.model.ts`.

The separate `doc.zip` contains earlier draft architecture documents. Where those drafts describe organization login by employee phone number or treat an employee account as an organization account, this v1 specification supersedes that wording based on the explicit product decision in this project conversation: organization members log in with email, while employees log in with phone number. The three account scopes and separate login identifiers are intentional.

This is an architecture specification, not a claim that the target design has already been implemented or security-tested. The source inspection was static; no production database, runtime, build, automated test suite, or deployment configuration was available for verification.
