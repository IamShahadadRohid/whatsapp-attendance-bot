# Employee Domain — Database Schema

**Product:** Lead Bangladesh HRMS  
**Status:** Draft — proposed target database design  
**Version:** 1.0  
**Domain:** Employee Management  
**Database:** MongoDB  
**ODM:** Mongoose

## 1. Purpose

This document defines the proposed database structure for the Employee domain of Lead Bangladesh HRMS.

An Employee Profile represents one person's employment identity within one organization.

The Employee domain is responsible for:

- Employee personal and professional information.
- Employee identification and employee codes.
- Employment information and lifecycle.
- Department, designation, manager, and work-location assignments.
- Employee contact information.
- Employee emergency contacts.
- Employment history.
- Assignment history.
- Employee Profile relationships with Employee Accounts.
- Employee relationships with Attendance, Scheduling, Leave, Payroll, and Documents.

Authentication credentials and login sessions are owned by the Identity domain. Employee documents and file storage are owned by Shared Infrastructure. Payroll-specific compensation and bank information are owned by the Payroll domain.

The design must support strict tenant isolation and preserve existing production employee and attendance data.

## 2. Domain Ownership and Boundaries

| Entity | Owning domain | Responsibility |
|---|---|---|
| `employee_profiles` | Employee | Main employee employment identity and profile |
| `employee_employment_history` | Employee | Employment lifecycle and historical changes |
| `employee_assignment_history` | Employee | Historical department, designation, manager, and location assignments |
| `employee_emergency_contacts` | Employee | Employee emergency contact records |
| `employee_accounts` | Identity | Employee login identity and credentials |
| `sessions` | Identity | Authenticated sessions |
| `file_assets` | Shared Infrastructure | Managed profile photos and employee files |
| `employee_documents` | Employee / Shared Infrastructure integration | Employee document metadata and ownership |
| Attendance records | Attendance | Attendance events and history |
| Schedule assignments | Scheduling | Employee work schedule assignments |
| Leave records | Leave | Employee leave applications and balances |
| Payroll records | Payroll | Employee compensation and payroll history |

This document defines Employee-owned data and the relationships needed by other domains. It does not redefine Identity, Organization, Attendance, Leave, Payroll, or Shared Infrastructure collections.

## 3. Core Design Decisions

The following decisions are mandatory for the target architecture:

1. Every Employee Profile belongs to exactly one organization.
2. An Employee Profile may exist without an Employee Account.
3. An Employee Account is a separate account type from an Organization Account.
4. An Employee Account belongs to exactly one Employee Profile.
5. An Employee Profile can have at most one active Employee Account.
6. An Employee Account belongs to the same organization as its Employee Profile.
7. Employee Accounts do not receive Organization roles.
8. Employee Accounts cannot access organization administration through their employee login.
9. Employee self-service is restricted to the authenticated employee's own records.
10. An Organization Account and an Employee Account are separate identities, even if they belong to the same real person.
11. Department, designation, manager, and primary work location are optional current assignments.
12. Historical employment and assignment information must be preserved.
13. Employee termination, account suspension, and profile archival are separate operations.
14. Employee records must not be physically deleted as part of ordinary employment termination.
15. All organization-owned Employee data must be tenant-scoped.

## 4. Collection Overview

| Collection | Purpose | Ownership |
|---|---|---|
| `employee_profiles` | Main employee profile and employment identity | Employee |
| `employee_employment_history` | Employment events and status history | Employee |
| `employee_assignment_history` | Historical organizational assignments | Employee |
| `employee_emergency_contacts` | Emergency contacts | Employee |
| `employee_accounts` | Employee login credentials and account status | Identity |
| `employee_documents` | Employee document metadata | Employee / Shared Infrastructure |
| `file_assets` | Physical file metadata and storage references | Shared Infrastructure |

`employee_accounts` and `file_assets` are referenced here but their complete schemas are defined by their owning domains.

## 5. Employee Profiles

### Collection: `employee_profiles`

Represents one person's employment identity within one organization.

An Employee Profile is not an authentication account.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Employee Profile identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeCode` | String | Yes | Organization-specific employee identifier |
| `firstName` | String | Yes | Employee first name |
| `lastName` | String | Yes | Employee last name |
| `fullName` | String | Yes | Normalized/display-ready full name |
| `nickname` | String | No | Preferred nickname |
| `preferredName` | String | No | Preferred display name |
| `profilePhotoAssetId` | ObjectId | No | Reference to managed profile photo |
| `dateOfBirth` | Date | No | Date of birth |
| `gender` | String | No | Gender value, subject to approved validation policy |
| `contact` | Object | No | Employee contact information |
| `addresses` | Object | No | Present and permanent address information |
| `employment` | Object | Yes | Current employment information |
| `currentAssignment` | Object | No | Current department, designation, manager, and location |
| `metadata` | Object | No | Approved non-sensitive extension data |
| `archivedAt` | Date/null | No | Profile archival timestamp |
| `archivedByAccountId` | ObjectId | No | Organization Account responsible for archival |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |
| `deletedAt` | Date/null | No | Reserved for controlled deletion workflows |

### 5.1 Employee code

`employeeCode` identifies an employee within an organization.

Rules:

- Required for every Employee Profile.
- Unique within its organization.
- Normalized consistently before saving.
- Must not be treated as a globally unique identity.
- Must remain stable unless an authorized correction process changes it.
- Employee code generation must be organization-scoped.
- Manual entry may be supported when authorized.
- Generated and manually entered codes must pass the same uniqueness validation.

The exact employee code format and sequence strategy remain implementation decisions.

### 5.2 Name fields

- `firstName` and `lastName` are required in the proposed target model.
- `fullName` is maintained as a normalized display value or derived consistently from the name fields.
- `nickname` is optional.
- `preferredName` is optional.
- Name changes must be auditable.
- The API must not allow arbitrary client values to create inconsistent first, last, and full-name representations.

The migration must preserve legacy `fullName` and `nickname` values. If first and last names cannot be reliably separated, the migration must use a documented mapping or retain the original full name for manual correction rather than guessing.

### 5.3 Profile photo

The Employee Profile stores a reference to a managed file asset:

`profilePhotoAssetId`

The Employee Profile must not store image binary data.

The Shared Infrastructure file service owns:

- Storage provider.
- Storage key or provider reference.
- MIME type.
- File size.
- Upload metadata.
- Access policy.
- Deletion and retention lifecycle.

The existing Cloudinary profile photo data must be migrated or retained as a compatible legacy asset reference until the new file asset workflow is ready.

### 5.4 Personal information

Optional personal information includes:

- Date of birth.
- Gender.
- Present address.
- Permanent address.

Access must be restricted according to employee privacy and organization permissions.

Do not expose personal information through employee list responses unless required by the user's permission and the specific operation.

## 6. Contact Information

### Proposed contact object

| Field | Type | Required | Description |
|---|---|---:|---|
| `contact.officialEmail` | String | No | Organization-related employee email |
| `contact.personalEmail` | String | No | Personal email address |
| `contact.alternatePhone` | String | No | Optional additional contact number |

The Employee Account's login phone number is stored in the Identity domain, not duplicated as an authentication field in `employee_profiles`.

### Rules

- Email values must be normalized consistently.
- Phone numbers must use a consistent international format when stored.
- Contact information must not be treated as the permanent identity key of an Employee Profile.
- Employee Account login phone verification is governed by the Identity and Authentication specifications.
- Changing an employee's contact email must not automatically change the Employee Account login phone.
- If the organization uses official email as an operational identifier, its uniqueness policy must be explicitly defined after auditing existing data.
- Contact details must be protected from unauthorized disclosure.

### Uniqueness decisions

The existing implementation enforces global uniqueness for `officialEmail` and `phoneNumber` on the legacy Employee model.

The target design separates Employee Account login phone from Employee Profile contact information.

Therefore:

- Employee Account phone uniqueness is an Identity-domain decision and must be verified against existing data before a unique index is introduced.
- Employee Profile official email uniqueness remains pending an audit and an explicit global-versus-organization-level decision.
- Do not assume the old global unique indexes can be transferred directly to the new collections without a duplicate-data audit.

## 7. Addresses

### Proposed address structure

An address object may contain:

- `line1`
- `line2`
- `city`
- `district`
- `state`
- `postalCode`
- `countryCode`

The Employee Profile may contain:

- `addresses.present`
- `addresses.permanent`

Rules:

- Address fields are optional.
- Country codes must use a consistent ISO format.
- Address changes must be validated and audited where appropriate.
- Address information must not be copied into attendance records as a substitute for actual attendance location evidence.

## 8. Employment Information

Employment information is stored in the `employment` object.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `employment.employmentType` | String | Yes | Employment contract/engagement type |
| `employment.workArrangement` | String | Yes | Office, remote, or approved hybrid arrangement |
| `employment.status` | String | Yes | Current employment lifecycle status |
| `employment.joiningDate` | Date | Yes | Employment start date |
| `employment.confirmationDate` | Date | No | Confirmation date |
| `employment.probationEndDate` | Date | No | Probation end date |
| `employment.noticeDate` | Date | No | Notice submission date |
| `employment.lastWorkingDate` | Date | No | Final working date |
| `employment.terminationDate` | Date | No | Employment termination date |
| `employment.terminationReason` | String | No | Approved termination reason |
| `employment.rehireEligible` | Boolean | No | Whether rehire is permitted |
| `employment.notes` | String | No | Restricted employment notes |

### 8.1 Employment types

Proposed initial values:

- `full_time`
- `part_time`
- `contract`
- `intern`
- `temporary`

The final values and organization-level customization rules must be approved before implementation.

### 8.2 Work arrangements

Proposed values:

- `office`
- `remote`
- `hybrid`

The existing implementation currently supports `office` and `remote`.

`hybrid` is a proposed target capability and must not be assumed to exist in legacy records.

Work arrangement is separate from employment type.

For example:

- Full-time + office.
- Full-time + remote.
- Contract + hybrid.

### 8.3 Employment status

Proposed values:

| Status | Meaning |
|---|---|
| `pending` | Employment record created but not yet active |
| `active` | Currently employed |
| `on_leave` | Temporarily away under an approved leave arrangement |
| `suspended` | Employment activities temporarily restricted |
| `notice_period` | Employee is serving notice |
| `terminated` | Employment has ended |
| `archived` | Historical profile retained outside normal active operations |

Status transitions must follow an approved employment lifecycle workflow.

Employment status must remain separate from Employee Account status.

Examples:

- Suspending an Employee Account must not automatically terminate employment.
- Terminating employment must not delete the Employee Account or its historical association.
- Archiving a profile must not delete attendance, leave, payroll, documents, or audit records.
- An employee on approved leave must not be treated as terminated.

The exact transition matrix and authorized actors must be defined in the Employee lifecycle workflow.

## 9. Current Organizational Assignment

### Embedded object: `currentAssignment`

Stores the employee's current organizational assignments.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `currentAssignment.departmentId` | ObjectId | No | Current department |
| `currentAssignment.designationId` | ObjectId | No | Current designation |
| `currentAssignment.managerEmployeeProfileId` | ObjectId | No | Direct manager |
| `currentAssignment.primaryWorkLocationId` | ObjectId | No | Primary work location |
| `currentAssignment.effectiveFrom` | Date | No | Effective start date of current assignment |

### Rules

- Every assigned department must belong to the same organization.
- Every assigned designation must belong to the same organization.
- If a designation references a department, that relationship must be valid.
- Every assigned manager must be an Employee Profile in the same organization.
- An employee cannot be their own manager.
- Every assigned primary work location must belong to the same organization.
- All assignment references are optional until assigned.
- Inactive or archived reference records must not be assigned to new employees unless an explicit historical or exception workflow permits it.
- Assignment changes must be recorded in `employee_assignment_history`.
- Current assignments must not silently rewrite historical attendance, leave, payroll, or schedule records.

The initial design supports one current department, one current designation, one direct manager, and one primary work location.

Multiple simultaneous departments, managers, or work locations require a separate approved design.

## 10. Employment History

### Collection: `employee_employment_history`

Stores important employment lifecycle events and changes.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | History record identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee Profile |
| `eventType` | String | Yes | Employment event type |
| `previousValues` | Object | No | Relevant previous employment values |
| `newValues` | Object | No | Relevant new employment values |
| `effectiveAt` | Date | Yes | Effective date/time |
| `recordedAt` | Date | Yes | When the event was recorded |
| `actorAccountType` | String | Yes | Actor account type |
| `actorAccountId` | ObjectId | No | Actor account identifier |
| `reason` | String | No | Change reason |
| `metadata` | Object | No | Approved event metadata |
| `createdAt` | Date | Yes | Record creation timestamp |

### Event types

Initial proposed values:

- `employment_created`
- `employment_activated`
- `employment_type_changed`
- `work_arrangement_changed`
- `probation_updated`
- `employment_confirmed`
- `leave_status_changed`
- `suspension_started`
- `suspension_ended`
- `notice_submitted`
- `employment_terminated`
- `employment_reactivated`
- `profile_archived`
- `profile_unarchived`
- `employment_data_corrected`

### Rules

- History records must be tenant-scoped.
- History must reference an Employee Profile in the same organization.
- History records should be append-only for ordinary application workflows.
- Corrections must create a new correction event rather than silently rewriting prior events.
- The event must identify the actor and effective date.
- Sensitive information must not be copied unnecessarily into history payloads.
- Historical records must be retained according to the approved data retention policy.

## 11. Assignment History

### Collection: `employee_assignment_history`

Stores previous and current organizational assignments.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Assignment history identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee Profile |
| `assignmentType` | String | Yes | Assignment category |
| `previousReferenceId` | ObjectId/null | No | Previous assigned entity |
| `newReferenceId` | ObjectId/null | No | Newly assigned entity |
| `effectiveFrom` | Date | Yes | Effective start date |
| `effectiveTo` | Date/null | No | Effective end date |
| `recordedAt` | Date | Yes | When the change was recorded |
| `actorAccountType` | String | Yes | Actor account type |
| `actorAccountId` | ObjectId | No | Actor account identifier |
| `reason` | String | No | Reason for assignment change |
| `createdAt` | Date | Yes | Creation timestamp |

### Assignment types

- `department`
- `designation`
- `manager`
- `primary_work_location`

### Rules

- Each history record belongs to one Employee Profile and one organization.
- Every referenced employee, department, designation, or work location must belong to the same organization.
- The effective date range must be logically valid.
- A closed historical assignment must not overlap an incompatible assignment of the same type.
- Current assignment changes must be reflected in `employee_profiles.currentAssignment`.
- Historical assignment records must not be rewritten to match later organizational changes.
- Assignment history must support reconstruction of an employee's organizational placement at a historical point in time.

## 12. Emergency Contacts

### Collection: `employee_emergency_contacts`

Stores one or more emergency contacts for an Employee Profile.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Emergency contact identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee Profile |
| `name` | String | Yes | Contact person's name |
| `relationship` | String | No | Relationship to employee |
| `phoneNumber` | String | Yes | Emergency contact phone |
| `email` | String | No | Emergency contact email |
| `address` | Object | No | Contact address |
| `isPrimary` | Boolean | Yes | Whether this is the primary emergency contact |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### Rules

- Every emergency contact belongs to one Employee Profile.
- Employee Profile and emergency contact must share the same organization.
- Emergency contact phone numbers are not Employee Account login identifiers.
- The application should support one primary emergency contact per Employee Profile.
- Emergency contact information must have restricted access.
- Changes must be auditable.

### Indexes

- `{ organizationId: 1, employeeProfileId: 1 }`
- A partial unique index for one primary contact per Employee Profile, where `isPrimary` is true.

## 13. Employee Account Relationship

### Collection owner: Identity domain

Employee login identity is stored in `employee_accounts`.

The Employee domain must not store:

- Employee Account password hashes.
- Employee Account refresh tokens.
- Employee Account access tokens.
- Employee Account session records.
- Employee Account token version.
- Employee Account login verification secrets.

### Relationship

An Employee Profile may have zero or one active Employee Account.

An Employee Account must reference exactly one Employee Profile.

The Employee Account must contain:

- Its organization reference.
- Its Employee Profile reference.
- Phone number used for employee login.
- Password hash.
- Account status.
- Verification and login metadata.

The exact field definitions are owned by the Identity schema.

### Rules

- `employee_accounts.employeeProfileId` must be unique.
- Employee Account and Employee Profile must belong to the same organization.
- Employee Account must not reference a profile in another organization.
- An Employee Profile can exist before employee login is enabled.
- Employee Account creation must follow an authorized onboarding workflow.
- Disabling an Employee Account must not automatically terminate employment.
- Terminating employment must trigger the approved Employee Account access-restriction workflow.
- Employee Account must not inherit Organization Account permissions.
- Employee Account must not be linked to an Organization Account as an authentication shortcut.

A person who requires both employee self-service and organization administration must use separate account identities.

## 14. Employee Documents

Employee document metadata is managed through the Employee domain and Shared Infrastructure.

The physical file storage mechanism is owned by Shared Infrastructure.

Potential document categories include:

- Identity document.
- Employment contract.
- Educational certificate.
- Experience certificate.
- Appointment letter.
- Confirmation letter.
- Resignation letter.
- Other approved employee documents.

The `employee_documents` collection may contain:

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Document record identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee Profile |
| `fileAssetId` | ObjectId | Yes | Managed file asset |
| `documentType` | String | Yes | Document category |
| `displayName` | String | Yes | Document display name |
| `description` | String | No | Document description |
| `uploadedByAccountType` | String | Yes | Uploading account type |
| `uploadedByAccountId` | ObjectId | No | Uploading account |
| `status` | String | Yes | Active, archived, or deleted according to retention policy |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

Rules:

- The Employee Profile must belong to the same organization.
- The referenced file asset must be authorized for the same organization.
- File access must be permission-controlled.
- Employee document files must not be publicly accessible by default.
- Deleting document metadata must not automatically delete a file that is subject to retention or referenced elsewhere.
- Download and access events should be auditable.
- Document retention rules must be defined before permanent deletion is implemented.

## 15. Relationships with Other Domains

| Related domain/entity | Relationship | Constraint |
|---|---|---|
| Organization | Organization → Employee Profile | One organization has many profiles |
| Department | Department → Employee Profile | Optional current assignment |
| Designation | Designation → Employee Profile | Optional current assignment |
| Work Location | Work Location → Employee Profile | Optional primary assignment |
| Employee Profile | Employee Profile → Manager Employee Profile | Optional self-reference |
| Employee Profile | Employee Profile → Employee Account | Zero or one account per profile |
| Employee Profile | Employee Profile → Employment History | One-to-many |
| Employee Profile | Employee Profile → Assignment History | One-to-many |
| Employee Profile | Employee Profile → Emergency Contacts | One-to-many |
| Employee Profile | Employee Profile → Employee Documents | One-to-many |
| Employee Profile | Employee Profile → Attendance Records | One-to-many |
| Employee Profile | Employee Profile → Schedule Assignments | One-to-many |
| Employee Profile | Employee Profile → Leave Requests | One-to-many |
| Employee Profile | Employee Profile → Payroll Records | One-to-many |

Other domains own their respective business records. This schema defines the Employee Profile reference and tenant constraints, not their full data structures.

## 16. Validation and Data Integrity

The backend must validate:

1. The organization exists and is eligible for the requested operation.
2. The Employee Profile belongs to the authenticated organization context.
3. Employee code is unique within the organization.
4. Every assigned department belongs to the same organization.
5. Every assigned designation belongs to the same organization.
6. Every assigned manager belongs to the same organization.
7. An employee cannot be their own manager.
8. Every assigned primary work location belongs to the same organization.
9. Employee Account and Employee Profile organization IDs match.
10. One Employee Profile has at most one active Employee Account.
11. Employment dates are logically consistent.
12. Employment status changes follow the approved transition rules.
13. Assignment effective dates are logically consistent.
14. Emergency contacts and documents belong to the same organization as the Employee Profile.
15. Employee self-service operations are restricted to the authenticated Employee Profile.
16. Sensitive personal and employment information is returned only to authorized callers.

MongoDB does not enforce conventional foreign keys. All same-organization references must be validated by backend services.

## 17. Employee Lifecycle

Employee lifecycle operations must be distinct:

### Creation

- An authorized Organization Account creates the Employee Profile.
- The employee code is generated or manually supplied.
- Employment details are recorded.
- Organizational assignments may be supplied.
- Employee Account creation may happen during onboarding or later through a separate authorized workflow.

### Activation

- Employment status becomes active through an authorized workflow.
- Employee Account activation is a separate Identity-domain action.
- An active Employee Profile does not automatically imply that an Employee Account exists.

### Suspension

- Employment suspension and Employee Account suspension are separate states.
- The relevant workflow must define whether account access is restricted.
- Historical records remain available to authorized users.

### Termination

- Employment status becomes terminated.
- Termination date and reason are recorded where applicable.
- Employee Account access is restricted through an approved Identity workflow.
- Historical attendance, leave, payroll, documents, and audit records remain preserved.

### Archival

- Archival moves a profile out of normal operational workflows.
- Archival must not delete historical business records.
- Automatic archival after termination may be supported after an approved period and exception workflow.
- The archival period and exception rules remain open.

### Reactivation

- Reactivation requires an authorized workflow.
- Historical employment events remain preserved.
- Employee Account reactivation is separately authorized.
- Rehire may require a new employment period or a new Employee Profile depending on the approved rehire policy. This must be decided before implementation.

## 18. Privacy and Access Control

- Employee Profiles are organization-owned records.
- Employees may access only their own permitted profile information.
- Employee Accounts must not access another employee's profile by changing an ID in a request.
- Organization Accounts may access employee information only when their role and permissions allow it.
- Emergency contact details must be restricted.
- Personal information must not be included unnecessarily in list responses.
- Employee document downloads must be authorized.
- Sensitive changes must be audited.
- Password hashes, tokens, OTP values, and other authentication secrets must never be stored in Employee Profile records.
- Platform access must not automatically provide access to Employee records.

## 19. Index Strategy

Initial proposed indexes:

### `employee_profiles`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, employeeCode: 1 }` | Organization-scoped employee code |
| `{ organizationId: 1, "employment.status": 1 }` | Employee status filtering |
| `{ organizationId: 1, fullName: 1 }` | Employee listing and search |
| `{ organizationId: 1, "currentAssignment.departmentId": 1 }` | Department filtering |
| `{ organizationId: 1, "currentAssignment.designationId": 1 }` | Designation filtering |
| `{ organizationId: 1, "currentAssignment.managerEmployeeProfileId": 1 }` | Reporting hierarchy |
| `{ organizationId: 1, "currentAssignment.primaryWorkLocationId": 1 }` | Location filtering |
| `{ organizationId: 1, archivedAt: 1 }` | Archived profile queries |

### `employee_employment_history`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, employeeProfileId: 1, effectiveAt: -1 }` | Employee employment timeline |
| `{ organizationId: 1, eventType: 1, effectiveAt: -1 }` | Employment event reporting |

### `employee_assignment_history`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, employeeProfileId: 1, assignmentType: 1, effectiveFrom: -1 }` | Assignment history |
| `{ organizationId: 1, assignmentType: 1, newReferenceId: 1 }` | Assignment reference lookup |

### `employee_emergency_contacts`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, employeeProfileId: 1 }` | Employee contact lookup |
| Partial unique `{ organizationId: 1, employeeProfileId: 1, isPrimary: 1 }` where `isPrimary: true` | One primary emergency contact |

### `employee_documents`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, employeeProfileId: 1, createdAt: -1 }` | Employee document listing |
| `{ organizationId: 1, fileAssetId: 1 }` | File reference lookup |

### Index rules

- Build unique indexes only after duplicate audits.
- Indexes must match actual query patterns.
- Every tenant-owned collection must have tenant-scoped query indexes.
- Optional fields must use appropriate partial indexes where uniqueness is required.
- Index creation must be part of a controlled migration.
- Do not introduce global uniqueness constraints without reviewing existing production data.

## 20. Migration from the Existing Employee Model

The current source implementation uses an `employees` collection.

The existing Employee model includes:

- `organizationId`
- `employeeCode`
- `fullName`
- `nickname`
- `profilePhoto`
- `designation`
- `officialEmail`
- `phoneNumber`
- `passwordHash`
- `employmentType`
- `homeLocation`
- `department`
- `tokenVersion`
- `mustChangePassword`
- `isActive`
- timestamps

The target architecture separates Employee Profile data from Employee Account authentication data.

### Proposed mapping

| Existing `employees` field | Target | Migration treatment |
|---|---|---|
| `_id` | `employee_profiles._id` | Preserve ID where feasible |
| `organizationId` | `employee_profiles.organizationId` | Preserve and validate |
| `employeeCode` | `employee_profiles.employeeCode` | Preserve after normalization and duplicate audit |
| `fullName` | `firstName`, `lastName`, `fullName` | Preserve full name; do not guess name parts |
| `nickname` | `employee_profiles.nickname` | Preserve |
| `profilePhoto.url` | `file_assets` / profile photo reference | Migrate or retain compatible legacy asset reference |
| `profilePhoto.publicId` | `file_assets` provider reference | Preserve for Cloudinary migration |
| `designation` | `currentAssignment.designationId` | Map legacy text to approved Designation records |
| `officialEmail` | `contact.officialEmail` | Preserve; review uniqueness policy |
| `phoneNumber` | `employee_accounts.phoneNumber` | Move to Identity domain after duplicate and account audit |
| `passwordHash` | `employee_accounts.passwordHash` | Move to Identity domain; verify hash compatibility before cutover |
| `employmentType` | `employment.workArrangement` | Legacy values `office` and `remote` map to work arrangement |
| `homeLocation` | Employee Profile or location-related data | Preserve coordinates; confirm target ownership and purpose |
| `department` | `currentAssignment.departmentId` | Map legacy text to approved Department records |
| `tokenVersion` | Identity account/session security state | Move only after token/session design review |
| `mustChangePassword` | Employee Account security state | Move to Identity domain |
| `isActive` | Employment status and/or Employee Account status | Audit meaning before mapping; do not assume the two states are identical |
| `createdAt` | Employee Profile timestamps | Preserve |
| `updatedAt` | Employee Profile timestamps | Preserve or record migration timestamp separately |

### Important migration cautions

- Do not copy `passwordHash` into `employee_profiles`.
- Do not assume the current password hash format is compatible with the approved `hash-wasm` Argon2id implementation without testing actual stored hashes.
- Do not reset employee passwords automatically during migration.
- Do not map legacy `office` and `remote` values into employment contract types.
- Do not create Department or Designation records from unreviewed inconsistent text values.
- Preserve original department and designation text during migration for audit and rollback.
- Do not assume legacy `isActive` represents employment status alone.
- Do not delete the legacy `employees` collection during initial cutover.
- Do not break existing attendance records that reference legacy employee IDs.
- Preserve employee `_id` values where feasible so existing attendance references remain valid.
- If IDs cannot be preserved, maintain an explicit old-ID-to-new-ID migration map and validate every affected reference.

### Migration stages

1. Back up the production database.
2. Record employee, attendance, membership, and organization counts.
3. Audit duplicate employee codes, phone numbers, and official emails.
4. Audit missing or invalid organization references.
5. Audit password hash formats and employee account state.
6. Create target Employee Profile and Employee Account structures additively.
7. Migrate Employee Profile data.
8. Migrate authentication data into Employee Accounts through the Identity migration.
9. Map departments and designations after organization-level normalization.
10. Preserve Cloudinary photo references or migrate them into Shared Infrastructure.
11. Validate every employee-to-account and employee-to-organization relationship.
12. Validate historical attendance references.
13. Run compatibility reads and compare results.
14. Cut over employee reads and writes in a controlled release.
15. Retain rollback capability until production validation is complete.

## 21. Decisions Still Requiring Confirmation

| ID | Decision | Status |
|---|---|---|
| EMP-DEC-001 | One Employee Profile belongs to one organization | Approved |
| EMP-DEC-002 | Employee Account is separate from Organization Account | Approved |
| EMP-DEC-003 | Employee Profile may exist without Employee Account | Approved |
| EMP-DEC-004 | At most one active Employee Account per Employee Profile | Approved |
| EMP-DEC-005 | Employee self-service is restricted to own records | Approved |
| EMP-DEC-006 | Employee code unique within organization | Proposed; confirm format |
| EMP-DEC-007 | Employee Account phone globally unique | Proposed; audit existing data |
| EMP-DEC-008 | Official email uniqueness scope | Pending duplicate audit |
| EMP-DEC-009 | Employment type values | Pending approval |
| EMP-DEC-010 | Work arrangement values | Proposed; preserve legacy office/remote |
| EMP-DEC-011 | Employee status transition matrix | Pending lifecycle workflow |
| EMP-DEC-012 | Rehire uses same or new Employee Profile | Pending policy |
| EMP-DEC-013 | Automatic archival period | Pending policy |
| EMP-DEC-014 | Employee name parsing during migration | Pending migration rule |
| EMP-DEC-015 | Multiple work locations per employee | Pending Scheduling design |
| EMP-DEC-016 | Emergency contact maximum and validation | Pending implementation detail |
| EMP-DEC-017 | Employee document retention | Pending retention policy |
| EMP-DEC-018 | Profile photo migration to Shared Infrastructure | Pending file migration plan |
| EMP-DEC-019 | Employment and assignment history retention | Proposed append-only history; retention policy pending |

## 22. Approval Criteria

This document is ready for implementation planning when:

- Employee Profile ownership is approved.
- Employee Account separation is consistent with the Identity Model.
- Profile and account cardinality is approved.
- Employee fields and employment fields are reviewed.
- Current assignment relationships are approved.
- Employment history and assignment history requirements are approved.
- Emergency contact structure is approved.
- Employee lifecycle transitions are defined.
- Employee Account phone uniqueness is resolved after data audit.
- Official email uniqueness is resolved.
- Employee document ownership and file storage integration are approved.
- Existing employee and attendance migration mappings are validated.
- Indexes and migration constraints are reviewed.

**Implementation must not begin using this draft as a final production schema until the relevant decisions, indexes, migration mappings, and authorization rules are reviewed and approved.**