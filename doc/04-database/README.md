# Lead Bangladesh HRMS
# Database Schema & Entity Relationship Design

**Document:** Target Database Schema and ERD  
**Version:** 0.1  
**Status:** Draft for review  
**Database:** MongoDB  
**ODM:** Mongoose  
**Architecture:** Multi-tenant, domain-oriented  
**Related document:** Foundation Architecture Specification v1

---

## 1. Database Design Principles

The target database must follow these principles:

1. Every business domain owns its collections and business rules.
2. Every organization-owned document must contain a required `organizationId`.
3. Tenant ownership must be validated by the backend, not trusted from client input.
4. Platform-owned data must remain separate from organization-owned data.
5. Employee self-service must be scoped to the authenticated employee's own profile.
6. Authentication credentials must be stored separately from employee profile information.
7. Historical business records must remain available after employee termination or account deactivation.
8. Important changes must be auditable.
9. Financial and attendance records must preserve the values and rules used when they were created.
10. New schema design must not depend on legacy collection structures.
11. Existing production records must be migrated and preserved, not discarded.
12. Collections must be designed with future HRMS modules in mind.

### 1.1 MongoDB document conventions

Unless a domain requires otherwise, documents should use:

- `_id`: MongoDB ObjectId.
- `createdAt`: Date.
- `updatedAt`: Date.
- `createdBy`: actor reference where applicable.
- `updatedBy`: actor reference where applicable.
- `organizationId`: required ObjectId for tenant-owned documents.
- `status`: explicit lifecycle status where applicable.

Use embedded documents for small, tightly coupled values that are normally read and updated together.

Use separate collections for independently managed entities, historical records, approval workflows, financial transactions and records that require independent indexing.

### 1.2 Reference and ownership conventions

A MongoDB reference is not a database-enforced foreign key.

The service layer must validate:

- Referenced document exists.
- Referenced document belongs to the expected organization.
- Referenced employee belongs to the expected organization.
- Referenced account belongs to the expected identity scope.
- Referenced record is in a valid lifecycle state.

For organization-owned documents, queries should normally include both `_id` and `organizationId`.

---

## 2. Identity and Authentication Collections

The approved authentication architecture has three separate account types.

| Collection | Ownership | Purpose |
|---|---|---|
| `platform_accounts` | Platform | Platform login identities |
| `organization_accounts` | Organization | Organization Owner, Admin and HR login identities |
| `employee_accounts` | Organization | Employee phone-based login identities |
| `sessions` | Identity | Active authentication sessions |
| `refresh_tokens` | Identity | Rotating refresh-token records |
| `password_reset_requests` | Identity | Password recovery workflows |
| `account_verification_requests` | Identity | Email or phone verification |
| `organization_roles` | Organization | Organization role definitions |
| `platform_roles` | Platform | Platform role definitions |
| `platform_permissions` | Platform | Platform permission definitions |
| `organization_permissions` | Shared definitions | Organization permission catalogue |

### 2.1 Platform Accounts

Collection: `platform_accounts`

Proposed fields:

| Field | Type | Description |
|---|---|---|
| `_id` | ObjectId | Account identifier |
| `fullName` | String | Full name |
| `email` | String | Normalized login email |
| `passwordHash` | String | Argon2id encoded password hash |
| `roleId` | ObjectId | Platform role |
| `status` | String | active, suspended, disabled |
| `tokenVersion` | Number | Credential/session invalidation version |
| `lastLoginAt` | Date | Last successful login |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Update timestamp |

Platform accounts must not automatically receive organization access.

### 2.2 Organization Accounts

Collection: `organization_accounts`

Proposed fields:

| Field | Type | Description |
|---|---|---|
| `_id` | ObjectId | Account identifier |
| `organizationId` | ObjectId | Required organization |
| `fullName` | String | Account holder name |
| `email` | String | Normalized login email |
| `passwordHash` | String | Argon2id encoded hash |
| `roleId` | ObjectId | Organization role |
| `status` | String | active, suspended, disabled |
| `tokenVersion` | Number | Credential/session invalidation version |
| `lastLoginAt` | Date | Last successful login |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Update timestamp |

An organization account belongs to exactly one organization.

It must not be used to switch between organizations.

The organization account is not the employee login account. A person who needs both organization HR/Admin access and employee self-service will have separate identities under the approved architecture.

### 2.3 Employee Accounts

Collection: `employee_accounts`

Proposed fields:

| Field | Type | Description |
|---|---|---|
| `_id` | ObjectId | Account identifier |
| `organizationId` | ObjectId | Required organization |
| `employeeId` | ObjectId | Linked employee profile |
| `phoneNumber` | String | Normalized international login number |
| `passwordHash` | String | Argon2id encoded hash |
| `status` | String | active, suspended, disabled |
| `tokenVersion` | Number | Credential/session invalidation version |
| `mustChangePassword` | Boolean | First-login password requirement |
| `lastLoginAt` | Date | Last successful login |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Update timestamp |

Rules:

- Employee login uses phone number and password only.
- One employee account links to exactly one employee profile.
- One employee profile has at most one employee account.
- Both records must belong to the same organization.
- Employee authentication must not grant organization-admin access.

### 2.4 Sessions

Collection: `sessions`

Proposed fields:

| Field | Type | Description |
|---|---|---|
| `_id` | ObjectId | Session identifier |
| `accountScope` | String | platform, organization, employee |
| `accountId` | ObjectId | Authenticated account identifier |
| `absoluteExpiresAt` | Date | Fixed 30-day expiry |
| `revokedAt` | Date | Revocation timestamp |
| `revocationReason` | String | Reason for revocation |
| `lastUsedAt` | Date | Last activity |
| `ipAddress` | String | Session IP where retained |
| `userAgent` | String | Client information |
| `createdAt` | Date | Login timestamp |

The 30-day absolute expiry must never be extended by activity or token refresh.

### 2.5 Refresh Tokens

Collection: `refresh_tokens`

Proposed fields:

| Field | Type | Description |
|---|---|---|
| `_id` | ObjectId | Token record identifier |
| `sessionId` | ObjectId | Related session |
| `familyId` | ObjectId | Refresh-token family |
| `tokenHash` | String | Hash of opaque refresh token |
| `status` | String | active, rotated, revoked |
| `replacedByTokenId` | ObjectId | Successor token |
| `expiresAt` | Date | Absolute session expiry |
| `usedAt` | Date | Rotation timestamp |
| `createdAt` | Date | Token creation timestamp |

Refresh rotation must be atomic.

Reuse of a previously rotated token must revoke the affected session/token family.

Raw refresh tokens must never be stored.

### 2.6 Password Hashing

The approved implementation baseline is `hash-wasm` Argon2id:

- `argon2id` for hashing.
- `argon2Verify` for verification.
- Node.js `randomBytes` for cryptographically secure random material where required.
- Unique salt per password.
- Store the complete encoded hash and verification parameters.
- Benchmark production Argon2id parameters.
- Rehash after successful login when parameters are upgraded.

Do not replace the existing hashing implementation without an explicit architectural decision.

---

## 3. Platform Collections

| Collection | Purpose |
|---|---|
| `organizations` | Organization and tenant records |
| `platform_accounts` | Platform user accounts |
| `platform_roles` | Platform role definitions |
| `platform_permissions` | Platform permission definitions |
| `platform_audit_logs` | Platform-level administrative events |
| `subscription_plans` | SaaS subscription plan definitions |
| `organization_subscriptions` | Organization subscription records |
| `platform_settings` | Global platform configuration |

### 3.1 Organizations

Collection: `organizations`

Proposed fields:

- `_id`
- `name`
- `slug`
- `legalName`
- `registrationNumber`
- `contactEmail`
- `contactPhone`
- `status`
- `timezone`
- `currency`
- `countryCode`
- `logo`
- `createdAt`
- `updatedAt`

Organization settings that change independently may be separated into domain-specific settings collections.

For example, attendance policy settings should not be mixed into general platform subscription data.

---

## 4. Organization Structure Collections

| Collection | Purpose |
|---|---|
| `departments` | Organization departments |
| `designations` | Job titles and designations |
| `work_locations` | Offices and approved work locations |
| `organization_settings` | General organization configuration |
| `organization_roles` | Organization role definitions |
| `organization_audit_logs` | Organization-level audit events |

### 4.1 Organization Roles

Collection: `organization_roles`

Proposed fields:

- `_id`
- `organizationId`
- `key`
- `name`
- `description`
- `permissions`: array of permission identifiers
- `isSystemRole`
- `isActive`
- `createdAt`
- `updatedAt`

Initial system roles:

- Owner
- Admin
- HR

The permission catalogue should include identifiers such as:

- `employees.view`
- `employees.create`
- `employees.update`
- `employees.deactivate`
- `attendance.view`
- `attendance.review`
- `attendance.correct`
- `leave.view`
- `leave.approve`
- `payroll.view`
- `payroll.process`
- `payroll.approve`
- `organization.settings.manage`

A role assignment must never grant permissions outside its organization context.

---

## 5. Employee Collections

| Collection | Purpose |
|---|---|
| `employee_profiles` | Main employee and employment profile |
| `employee_accounts` | Employee login identities |
| `employee_documents` | Employee document metadata |
| `employee_employment_history` | Employment changes and history |
| `employee_emergency_contacts` | Emergency contact information |
| `employee_compensation` | Effective-dated employee compensation |
| `employee_bank_accounts` | Payroll bank information, with restricted access |

### 5.1 Employee Profiles

Collection: `employee_profiles`

Proposed fields:

| Field | Type | Description |
|---|---|---|
| `_id` | ObjectId | Employee identifier |
| `organizationId` | ObjectId | Required tenant |
| `employeeCode` | String | Organization employee number |
| `fullName` | String | Employee name |
| `nickname` | String | Preferred display name |
| `profilePhoto` | Object | File reference or media metadata |
| `officialEmail` | String | Work email |
| `personalEmail` | String | Optional personal email |
| `departmentId` | ObjectId | Department |
| `designationId` | ObjectId | Designation |
| `workLocationId` | ObjectId | Primary work location |
| `employmentType` | String | Employment category |
| `employmentStatus` | String | active, on_leave, suspended, terminated |
| `joiningDate` | Date | Employment start date |
| `confirmationDate` | Date | Optional confirmation date |
| `terminationDate` | Date | Optional termination date |
| `reportingManagerId` | ObjectId | Optional manager employee |
| `address` | Object | Address information |
| `dateOfBirth` | Date | Restricted personal information |
| `gender` | String | Optional personal information |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Update timestamp |

Employee login phone and password credentials belong in `employee_accounts`, not in this profile collection.

### 5.2 Employee Documents

Collection: `employee_documents`

Proposed fields:

- `_id`
- `organizationId`
- `employeeId`
- `documentType`
- `title`
- `description`
- `fileId`
- `visibility`
- `uploadedBy`
- `uploadedAt`
- `expiresAt`
- `status`

Document access must be permission-controlled and tenant-scoped.

### 5.3 Employment History

Collection: `employee_employment_history`

Records important employment changes, including:

- Joining.
- Department changes.
- Designation changes.
- Reporting manager changes.
- Employment status changes.
- Salary/compensation changes where appropriate.
- Termination and rehire.

Historical entries should not be overwritten when a new employment event occurs.

---

## 6. Attendance Collections

| Collection | Purpose |
|---|---|
| `attendance_records` | Daily attendance records |
| `attendance_policies` | Versioned attendance rules |
| `attendance_adjustments` | Append-only correction records |
| `attendance_review_records` | Review and approval history |
| `attendance_location_events` | Optional detailed location verification events |

### 6.1 Attendance Records

Collection: `attendance_records`

Proposed fields:

- `_id`
- `organizationId`
- `employeeId`
- `attendanceDate` — YYYY-MM-DD in organization timezone
- `timezone`
- `attendancePolicyId`
- `policySnapshot`
- `scheduleAssignmentId`
- `status`
- `checkIn.at`
- `checkIn.method`
- `checkIn.location`
- `checkIn.locationAccuracy`
- `checkIn.reason`
- `checkIn.recordedBy`
- `checkOut.at`
- `checkOut.method`
- `checkOut.location`
- `checkOut.locationAccuracy`
- `checkOut.note`
- `checkOut.recordedBy`
- `isAutoCheckout`
- `requiresReview`
- `totalWorkedMinutes`
- `lateMinutes`
- `earlyDepartureMinutes`
- `createdAt`
- `updatedAt`

The policy snapshot preserves the rules used for the historical attendance record.

A later policy change must not silently recalculate previous attendance.

### 6.2 Attendance Adjustments

Collection: `attendance_adjustments`

Proposed fields:

- `_id`
- `organizationId`
- `attendanceRecordId`
- `employeeId`
- `adjustmentType`
- `previousValues`
- `newValues`
- `reason`
- `requestedBy`
- `approvedBy`
- `approvedAt`
- `createdAt`

Corrections must be traceable. Do not silently overwrite historical values without retaining the adjustment history.

### 6.3 Attendance Review Records

Collection: `attendance_review_records`

Proposed fields:

- `_id`
- `organizationId`
- `attendanceRecordId`
- `reviewType`
- `reviewStatus`
- `reviewReason`
- `reviewedBy`
- `reviewedAt`
- `createdAt`

---

## 7. Schedule and Holiday Collections

| Collection | Purpose |
|---|---|
| `work_schedules` | Reusable work schedules |
| `schedule_assignments` | Employee schedule assignments |
| `organization_holidays` | Organization holidays |
| `shift_templates` | Optional reusable shift definitions |

### 7.1 Work Schedules

Collection: `work_schedules`

Proposed fields:

- `_id`
- `organizationId`
- `name`
- `description`
- `timezone`
- `workingDays`
- `checkInRules`
- `checkOutRules`
- `absenceRules`
- `breakRules`
- `isDefault`
- `status`
- `effectiveFrom`
- `effectiveTo`
- `createdAt`
- `updatedAt`

### 7.2 Schedule Assignments

Collection: `schedule_assignments`

Proposed fields:

- `_id`
- `organizationId`
- `employeeId`
- `workScheduleId`
- `effectiveFrom`
- `effectiveTo`
- `assignedBy`
- `status`
- `createdAt`
- `updatedAt`

Schedule assignments must preserve historical effective dates.

### 7.3 Holidays

Collection: `organization_holidays`

Proposed fields:

- `_id`
- `organizationId`
- `date`
- `name`
- `description`
- `holidayType`
- `isRecurring`
- `createdBy`
- `createdAt`
- `updatedAt`

---

## 8. Leave Management Collections

Leave is part of the target architecture but will be implemented after foundation approval and migration.

| Collection | Purpose |
|---|---|
| `leave_types` | Annual, casual, sick and other leave categories |
| `leave_policies` | Eligibility and leave rules |
| `leave_balances` | Employee balance snapshots |
| `leave_requests` | Employee leave applications |
| `leave_transactions` | Balance credits, debits and reversals |
| `leave_approval_records` | Approval workflow history |

### 8.1 Leave Requests

Collection: `leave_requests`

Proposed fields:

- `_id`
- `organizationId`
- `employeeId`
- `leaveTypeId`
- `leavePolicyId`
- `startDate`
- `endDate`
- `requestedUnits`
- `reason`
- `status`
- `submittedAt`
- `currentApproverId`
- `createdAt`
- `updatedAt`

### 8.2 Leave Approval Records

Collection: `leave_approval_records`

Proposed fields:

- `_id`
- `organizationId`
- `leaveRequestId`
- `approverAccountId`
- `action`
- `comment`
- `actionAt`

The approval history must be retained even when a request is rejected, cancelled or resubmitted.

### 8.3 Leave Transactions

Collection: `leave_transactions`

Proposed fields:

- `_id`
- `organizationId`
- `employeeId`
- `leaveTypeId`
- `leaveRequestId`
- `transactionType`
- `units`
- `effectiveDate`
- `reason`
- `createdBy`
- `createdAt`

The transaction ledger is the authoritative history of leave balance changes. A balance collection may be maintained as a calculated snapshot for efficient reads.

---

## 9. Payroll Collections

Payroll must support salary, allowances, deductions, tax, payroll processing and payslips.

| Collection | Purpose |
|---|---|
| `payroll_settings` | Organization payroll configuration |
| `salary_components` | Allowance, earning, deduction and tax component definitions |
| `salary_structures` | Reusable salary structures |
| `employee_compensation` | Effective-dated employee compensation |
| `payroll_periods` | Monthly or custom payroll periods |
| `payroll_runs` | Payroll processing batches |
| `payroll_records` | Employee payroll results |
| `payroll_line_items` | Earnings, allowances, deductions and tax lines |
| `payroll_adjustments` | Approved payroll corrections |
| `payslips` | Generated employee payslips |
| `tax_configurations` | Applicable tax configuration and effective dates |

### 9.1 Payroll Records

Collection: `payroll_records`

Proposed fields:

- `_id`
- `organizationId`
- `payrollRunId`
- `payrollPeriodId`
- `employeeId`
- `compensationSnapshot`
- `grossPay`
- `totalAllowances`
- `totalDeductions`
- `taxAmount`
- `netPay`
- `currency`
- `status`
- `processedAt`
- `approvedAt`
- `createdAt`
- `updatedAt`

Payroll records must preserve the salary and tax values used at processing time. Later salary changes must not modify previously processed payroll.

### 9.2 Payroll Line Items

Collection: `payroll_line_items`

Proposed fields:

- `_id`
- `organizationId`
- `payrollRecordId`
- `componentId`
- `componentType`
- `nameSnapshot`
- `calculationType`
- `quantity`
- `rate`
- `amount`
- `isTaxable`
- `createdAt`

### 9.3 Payslips

Collection: `payslips`

Proposed fields:

- `_id`
- `organizationId`
- `employeeId`
- `payrollRecordId`
- `payslipNumber`
- `fileId`
- `issuedAt`
- `status`
- `createdAt`

Payslips must be accessible only to the employee concerned and authorized payroll users.

---

## 10. Shared Services Collections

| Collection | Purpose |
|---|---|
| `notifications` | In-app notifications |
| `notification_templates` | Notification templates |
| `file_assets` | File metadata and storage references |
| `audit_logs` | Cross-domain audit events |
| `invitations` | Account invitations |
| `system_jobs` | Optional durable background job records |
| `idempotency_records` | Optional protection against duplicate API operations |

Every shared record must identify its ownership context.

For example, notifications should contain a recipient account scope and account ID, and organization notifications must carry their `organizationId`.

File access must be checked against the owning organization and resource.

---

## 11. Initial Index Strategy

Indexes below are proposed. Final index definitions must be checked against real query patterns and duplicate-data audits before deployment.

### Identity

- `platform_accounts`: unique normalized email.
- `organization_accounts`: unique normalized email, subject to the uniqueness decision in Section 15.
- `employee_accounts`: unique normalized phone number.
- `employee_accounts`: unique `employeeId`.
- `sessions`: `{ accountScope: 1, accountId: 1, absoluteExpiresAt: 1 }`.
- `sessions`: `{ absoluteExpiresAt: 1 }`.
- `refresh_tokens`: unique `tokenHash`.
- `refresh_tokens`: `{ familyId: 1, status: 1 }`.

### Organization and employees

- `organizations`: unique `slug`.
- `departments`: unique `{ organizationId: 1, normalizedName: 1 }`.
- `designations`: unique `{ organizationId: 1, normalizedName: 1 }`.
- `employee_profiles`: unique `{ organizationId: 1, employeeCode: 1 }`.
- `employee_profiles`: `{ organizationId: 1, employmentStatus: 1, fullName: 1 }`.
- `employee_profiles`: `{ organizationId: 1, departmentId: 1 }`.

### Attendance

- `attendance_records`: unique `{ organizationId: 1, employeeId: 1, attendanceDate: 1 }`.
- `attendance_records`: `{ organizationId: 1, attendanceDate: 1, status: 1 }`.
- `attendance_records`: `{ organizationId: 1, requiresReview: 1, attendanceDate: 1 }`.
- `attendance_adjustments`: `{ organizationId: 1, attendanceRecordId: 1, createdAt: -1 }`.

### Schedule and leave

- `schedule_assignments`: `{ organizationId: 1, employeeId: 1, effectiveFrom: -1 }`.
- `organization_holidays`: unique `{ organizationId: 1, date: 1 }`.
- `leave_requests`: `{ organizationId: 1, employeeId: 1, startDate: -1 }`.
- `leave_requests`: `{ organizationId: 1, status: 1, submittedAt: -1 }`.
- `leave_transactions`: `{ organizationId: 1, employeeId: 1, leaveTypeId: 1, effectiveDate: -1 }`.

### Payroll

- `payroll_periods`: unique `{ organizationId: 1, periodKey: 1 }`.
- `payroll_records`: unique `{ organizationId: 1, payrollPeriodId: 1, employeeId: 1 }`.
- `payslips`: unique `{ organizationId: 1, payslipNumber: 1 }`.

### Index requirements

- Tenant-owned unique indexes must include `organizationId` unless a deliberately global uniqueness rule applies.
- Do not create unique indexes until existing duplicate records have been audited.
- TTL indexes may clean up expired session or token records, but application authorization must always check expiry itself.
- TTL deletion is asynchronous and must not be treated as the security enforcement mechanism.

---

## 12. Global Entity Relationship Diagram

The following is the first logical ERD. It shows major domain relationships, not every field or implementation detail.

```mermaid
erDiagram
    ORGANIZATION ||--o{ ORGANIZATION_ACCOUNT : owns
    ORGANIZATION ||--o{ EMPLOYEE_PROFILE : employs
    ORGANIZATION ||--o{ ORGANIZATION_ROLE : defines
    ORGANIZATION ||--o{ DEPARTMENT : has
    ORGANIZATION ||--o{ DESIGNATION : defines
    ORGANIZATION ||--o{ WORK_LOCATION : has

    PLATFORM_ACCOUNT ||--o{ SESSION : uses
    ORGANIZATION_ACCOUNT ||--o{ SESSION : uses
    EMPLOYEE_ACCOUNT ||--o{ SESSION : uses
    SESSION ||--o{ REFRESH_TOKEN : rotates

    ORGANIZATION_ROLE ||--o{ ORGANIZATION_ACCOUNT : assigned_to
    PLATFORM_ROLE ||--o{ PLATFORM_ACCOUNT : assigned_to

    EMPLOYEE_PROFILE ||--o| EMPLOYEE_ACCOUNT : has_login
    DEPARTMENT o|--o{ EMPLOYEE_PROFILE : contains
    DESIGNATION o|--o{ EMPLOYEE_PROFILE : assigned_to
    WORK_LOCATION o|--o{ EMPLOYEE_PROFILE : assigned_to

    EMPLOYEE_PROFILE ||--o{ EMPLOYEE_DOCUMENT : owns
    EMPLOYEE_PROFILE ||--o{ EMPLOYMENT_HISTORY : records

    ORGANIZATION ||--o{ ATTENDANCE_POLICY : configures
    ORGANIZATION ||--o{ ATTENDANCE_RECORD : owns
    EMPLOYEE_PROFILE ||--o{ ATTENDANCE_RECORD : has
    ATTENDANCE_POLICY o|--o{ ATTENDANCE_RECORD : governs
    ATTENDANCE_RECORD ||--o{ ATTENDANCE_ADJUSTMENT : corrected_by
    ATTENDANCE_RECORD ||--o{ ATTENDANCE_REVIEW_RECORD : reviewed_through

    ORGANIZATION ||--o{ WORK_SCHEDULE : defines
    WORK_SCHEDULE ||--o{ SCHEDULE_ASSIGNMENT : assigned_through
    EMPLOYEE_PROFILE ||--o{ SCHEDULE_ASSIGNMENT : receives
    ORGANIZATION ||--o{ ORGANIZATION_HOLIDAY : defines

    ORGANIZATION ||--o{ LEAVE_TYPE : defines
    ORGANIZATION ||--o{ LEAVE_POLICY : defines
    EMPLOYEE_PROFILE ||--o{ LEAVE_REQUEST : submits
    LEAVE_TYPE ||--o{ LEAVE_REQUEST : categorizes
    LEAVE_REQUEST ||--o{ LEAVE_APPROVAL_RECORD : reviewed_through
    EMPLOYEE_PROFILE ||--o{ LEAVE_TRANSACTION : has
    LEAVE_TYPE ||--o{ LEAVE_TRANSACTION : tracks

    ORGANIZATION ||--o{ SALARY_STRUCTURE : defines
    EMPLOYEE_PROFILE ||--o{ EMPLOYEE_COMPENSATION : receives
    ORGANIZATION ||--o{ PAYROLL_PERIOD : defines
    PAYROLL_PERIOD ||--o{ PAYROLL_RUN : processed_in
    PAYROLL_RUN ||--o{ PAYROLL_RECORD : generates
    EMPLOYEE_PROFILE ||--o{ PAYROLL_RECORD : receives
    PAYROLL_RECORD ||--o{ PAYROLL_LINE_ITEM : contains
    PAYROLL_RECORD ||--o| PAYSLIP : generates
```

---

## 13. Domain Ownership

| Domain | Owns | Must not own |
|---|---|---|
| Identity | Accounts, sessions, refresh tokens, verification | Employee employment data |
| Platform | Organizations, platform users, platform configuration | Tenant attendance records |
| Organization | Departments, designations, locations, roles | Platform authentication |
| Employee | Employee profiles and employment history | Authentication session lifecycle |
| Attendance | Policies, records, reviews, adjustments | Employee identity |
| Scheduling | Work schedules, assignments, holidays | Attendance record history |
| Leave | Leave types, policies, requests, balances, transactions | Payroll processing |
| Payroll | Compensation, salary, payroll runs, payslips | Employee login credentials |
| Shared Services | Notifications, file metadata, audit events | Unrestricted tenant data access |

---

## 14. Existing Database to Target Database Mapping

The current backend source contains these relevant model/collection names.

| Existing collection/model | Target collection | Migration direction |
|---|---|---|
| `admins` / Admin | `platform_accounts` or reviewed platform account mapping | Transform credentials and roles after identity audit |
| `platform_users` | `platform_accounts` | Reconcile duplicate platform identity models |
| `organizations` | `organizations` | Preserve IDs where practical; normalize settings |
| `employees` | `employee_profiles` | Move authentication fields out of employee profile |
| Employee password fields | `employee_accounts` | Create linked employee login identities |
| `organization_memberships` | `organization_accounts` and `organization_roles` | Rebuild according to approved one-organization account model |
| `attendance_records` | `attendance_records` | Preserve historical records; require tenant ownership after reconciliation |
| `company_schedules` | `work_schedules` and/or organization attendance policy | Normalize schedule and policy responsibilities |
| `company_holidays` | `organization_holidays` | Preserve dates and organization relationships |

The mapping is logical, not an instruction to rename collections immediately.

Existing data must first be profiled for duplicates, missing organization IDs, invalid references, and incompatible account relationships.

### 14.1 Important existing-model findings

Static inspection of the supplied source archive found:

- The existing `Admin` model uses globally unique email and roles `super_admin` and `manager`.
- The existing `PlatformUser` model is a second platform account model with roles `platform_owner`, `platform_admin` and `platform_support`.
- The existing Employee model stores employee profile information and also contains password-related fields.
- The existing Employee model uses globally unique `officialEmail` and `phoneNumber`.
- The existing Attendance model permits a missing `organizationId`.
- The existing Organization Membership model supports `admin` and `employee` member types, with roles `owner`, `admin`, `moderator` and `employee`.
- The existing Schedule and Holiday models also permit a missing `organizationId`.

These are migration findings, not target design decisions.

The new target design must resolve the duplicate platform account models, separate employee login credentials from employee profiles, and require tenant ownership on all organization-owned records.

---

## 15. Decisions Requiring Approval

The following decisions should be resolved before final Mongoose schema implementation.

### DB-DEC-001: Organization account email uniqueness

Proposal: globally unique normalized email within `organization_accounts`.

Reason: organization accounts authenticate using email without an organization switch or multi-organization context.

Before enforcing this, audit existing organization account data for duplicate emails.

**Status:** Proposed; approval required.

### DB-DEC-002: Employee login phone uniqueness

Proposal: globally unique normalized international phone number within `employee_accounts`.

Reason: employee login uses phone number without an organization selection step.

Audit existing employee phone numbers and normalize them before index creation.

**Status:** Proposed; approval required.

### DB-DEC-003: Platform account consolidation

The existing `admins` and `platform_users` models overlap.

The target will have one platform account model. Existing records must be mapped based on actual permissions and account usage.

**Status:** Target direction established; mapping requires audit.

### DB-DEC-004: Organization account and employee account separation

Use separate collections and credentials.

A person who needs both HR/Admin access and employee self-service will have separate accounts under the approved authentication architecture.

**Status:** Approved by the authentication architecture.

### DB-DEC-005: Organization role mapping

Target roles are Owner, Admin and HR.

Existing Moderator permissions must be reviewed individually before migration. Do not automatically map every Moderator to HR without permission analysis.

**Status:** Target roles established; legacy mapping pending.

### DB-DEC-006: MongoDB transaction requirements

Refresh-token rotation, payroll processing, leave balance transactions and other multi-document critical operations may require MongoDB transactions.

Confirm production MongoDB deployment supports transactions and define transaction boundaries before implementation.

**Status:** Technical confirmation required.

### DB-DEC-007: Employee account creation

Define whether employee accounts are created automatically during onboarding or through an invitation/activation workflow.

The account must not become active until the required verification and activation steps are complete.

**Status:** Workflow design required.


### DB-DEC-008 — Organization Account Role Cardinality

**Status:** Approved

Each Organization Account has exactly one active Organization role.

Initial system roles:

- `owner`
- `admin`
- `hr`

The Organization Account stores a `roleId` referencing one role belonging to the same organization.

Rules:

- `roleId` is required for an active Organization Account.
- The referenced role must belong to the same organization as the account.
- A role contains a defined set of Organization permission identifiers.
- Effective Organization permissions are derived from the assigned role.
- An Organization Account cannot hold multiple simultaneous roles.
- Direct account-level permission overrides are not supported in the initial version.
- Role changes must be authorized and audited.
- Employee Accounts do not receive Organization roles.
- Platform roles and permissions remain separate.

Custom roles are not included in the initial implementation. The initial system roles are maintained by the application and cannot be deleted or have their protected identity changed through ordinary organization administration.

The schema must not include an Organization Role Assignment collection in the initial version. The account's `roleId` is the authoritative role relationship.

---

## 16. Design Approval Criteria

This database design is ready for detailed schema implementation when:

- All three account scopes are represented correctly.
- Platform and organization authorization remain separate.
- Employee profile and employee authentication are separated.
- Every tenant-owned collection has a required organization reference.
- All important relationships and tenant validation rules are documented.
- Unique constraints have been checked against existing data.
- Attendance history and policy snapshots are preserved.
- Leave and Payroll are represented in the target architecture.
- Indexes are aligned with expected query patterns.
- The ERDs agree with the collection catalogue.
- Migration mapping is defined for all existing collections.

**Next document:** Detailed Collection Schemas and Index Definitions.

**Following document:** Detailed Migration and Data Reconciliation Plan.