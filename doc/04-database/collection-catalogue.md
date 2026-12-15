# Collection Catalogue

**Status:** Draft — Initial Inventory  
**Version:** 1.2

## 1. Purpose

This document provides an inventory of the database collections required by the Workforce SaaS.

It identifies:

- Proposed collection names.
- Logical ownership.
- Tenant ownership.
- Collection purpose.
- Current design status.

This is an initial inventory, not a finalized database schema.

The final collection list will be produced after domain modeling, relationship design, and ERD preparation.

## 2. Collection Ownership Categories

Every collection must belong to one of these ownership categories.

| Ownership category | Description |
|---|---|
| Platform-owned | Managed centrally by the SaaS platform |
| Organization-owned | Belongs to exactly one organization |
| Shared | Provides common reference or infrastructure functionality across multiple contexts |

Shared infrastructure does not mean that organization-owned data is accessible across organizations.

The tenant-owned column in the inventory identifies whether records require organization-level isolation. It does not replace the ownership category.

## 3. Identity and Access Collections

These collections support authentication, account identity, sessions, and authorization.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| User accounts | Identity Services | Context-dependent | Authentication identities for Platform Accounts and Organization Accounts | Proposed |
| Sessions | Identity Services | Context-dependent | Active and revocable authentication sessions | Proposed |
| Platform roles | Platform | No | Platform-level role definitions | Proposed |
| Platform permissions | Platform | No | Platform-level permission definitions | Proposed |
| Organization roles | Organization / Access Control | Yes | Organization-specific role definitions, if supported | Proposed |
| Organization permissions | Shared Access Control | No | Permission definitions available to organization authorization contexts | Proposed |
| Role assignments | Access Control | Context-dependent | Assign roles to authorized accounts within their respective contexts | Proposed |

### 3.1 Identity Design Constraints

- There are two conceptual account types: Platform Account and Organization Account.
- An Employee Account is an Organization Account associated with an Employee Profile. It is not a separate account type.
- Platform and Organization Accounts must have separate authentication and authorization contexts.
- Each Organization Account belongs to exactly one organization.
- An Organization Account must not switch between organizations.
- Every Employee Profile must be associated with exactly one Organization Account.
- An Organization Account may be associated with zero or one Employee Profile.
- Organization HR/Admin users are employees in the current design. They use their employee-linked Organization Account, with additional permissions determining access to administrative features.
- An Organization Account without an Employee Profile is only a possible future exception if a separate administrative-only use case is explicitly approved. It is not the normal HR/Admin account model.
- A person working for multiple organizations must use separate Organization Accounts and Employee Profiles.
- An Employee Profile must never be shared across organizations.
- An Organization Account and its associated Employee Profile must belong to the same organization.

### 3.2 Organization Membership Decision

A separate `Organization memberships` collection is not currently required by the approved identity model.

Each Organization Account has a logical relationship with exactly one organization.

Whether a separate collection is needed for another purpose, such as role assignments or account history, will be evaluated during detailed modeling.

The physical representation of the Organization Account-to-Organization relationship remains open.

### 3.3 Platform Membership Decision

Platform access must remain separate from Organization access.

The final design will determine whether platform roles and access information are represented directly on Platform Accounts or through separate authorization structures.

A Platform Membership collection is not currently a required collection.

### 3.4 Account Storage Decision

The logical account model is defined, but the physical database structure remains open.

The final design may use:

- One shared account collection with strictly separated account types and authentication contexts.
- Separate Platform Account and Organization Account collections.

Either approach must preserve the approved identity and authentication boundaries.

The logical distinction between Platform Accounts and Organization Accounts must remain clear regardless of the physical storage approach.

## 4. Platform Collections

These collections support SaaS platform administration and organization lifecycle management.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Organizations | Platform | No | Organization registration and tenant records | Proposed |
| Subscription plans | Platform | No | Available SaaS plans | Future / Proposed |
| Organization subscriptions | Platform | No | Organization subscription information | Future / Proposed |
| Platform audit logs | Platform | No | Platform administrative activity | Proposed |
| Platform configuration | Platform | No | Global application configuration | Proposed |

Subscription and billing collections will be modeled according to the final SaaS business requirements.

## 5. Organization and Employee Collections

These collections represent organization structure, employee identities, and employment information.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Employee profiles | Organization — Employee domain | Yes | Employee profiles and employment identities | Proposed |
| Departments | Organization | Yes | Organization departments | Proposed |
| Designations | Organization | Yes | Job titles and positions | Proposed |
| Work locations | Organization | Yes | Office and work location definitions | Proposed |
| Employee documents | Organization — Employee domain | Yes | Employee-related documents | Proposed |
| Employee history | Organization — Employee domain | Yes | Important employment changes and history | Proposed |

### 5.1 Employee Collection Ownership

The Organization domain owns employee profiles and their employment lifecycle.

This includes responsibility for:

- Employee profile creation and management.
- Employee information and employment details.
- Employee-to-organization relationships.
- Employee lifecycle and status changes.
- Employment history and related records.

The Employee module provides the employee-facing experience, such as:

- Viewing personal and employment information.
- Updating permitted profile information.
- Accessing attendance and leave information.
- Viewing payroll information and payslips.
- Accessing employee documents.

The Employee module consumes organization-owned employee data. It does not create a separate employee identity or independently own the Employee Profile records.

### 5.2 Employee Identity Constraints

- Every Employee Profile belongs to exactly one organization.
- The Employee Profiles collection must remain logically separate from authentication accounts.
- Every Employee Profile must be associated with exactly one Organization Account.
- An Organization Account may be associated with zero or one Employee Profile.
- The associated Organization Account must belong to the same organization as the Employee Profile.
- An employee-linked Organization Account must not be associated with multiple Employee Profiles.
- Organization HR/Admin users must use their own employee-linked Organization Accounts under the current identity model.
- An Employee Profile must not be shared across organizations.
- Each Employee Profile must have one required primary phone number.
- The primary phone number must be globally unique across all Employee Profiles in the entire SaaS, regardless of organization.
- Phone numbers must be stored in a normalized international format, including the country code.
- Employee phone number changes must follow the approved phone verification process.

The final physical relationship between account records and employee records will be defined in the Identity ERD and detailed database design.

## 6. Attendance Collections

These collections support attendance operations and attendance policy management.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Attendance records | Organization — Attendance domain | Yes | Employee attendance history | Existing domain; redesign pending |
| Attendance policies | Organization — Attendance domain | Yes | Attendance rules and configurations | Proposed |
| Attendance adjustments | Organization — Attendance domain | Yes | Corrections to attendance records | Proposed |
| Attendance review records | Organization — Attendance domain | Yes | Review and approval history | Proposed |

The Organization domain owns attendance business rules and attendance records.

The Employee module provides employee-facing attendance operations, such as check-in, check-out, and attendance history.

The final design must determine whether adjustments and review history require separate collections or can be represented within related records.

Attendance records must preserve historical information even when an employee's employment status changes or the employee is no longer active.

## 7. Leave Management Collections

These collections support employee leave applications and organization leave administration.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Leave requests | Organization — Leave domain | Yes | Employee leave applications | Proposed |
| Leave types | Organization — Leave domain | Yes | Available leave categories | Proposed |
| Leave policies | Organization — Leave domain | Yes | Leave eligibility and rules | Proposed |
| Leave balances | Organization — Leave domain | Yes | Employee leave balance information | Proposed |
| Leave history | Organization — Leave domain | Yes | Leave-related historical information | Proposed |

The Organization domain owns leave policies, approval rules, balances, and leave records.

The Employee module provides the employee-facing leave application and leave information experience.

The final model must determine how leave balances are calculated, updated, and preserved historically.

## 8. Schedule and Holiday Collections

These collections support working schedules and organizational calendars.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Work schedules | Organization | Yes | Organization work schedules | Proposed |
| Schedule assignments | Organization | Yes | Employee schedule assignments | Proposed |
| Holidays | Organization | Yes | Organization holidays | Proposed |
| Weekly working days | Organization | Yes | Organization working-day configuration | Proposed |

The Organization domain owns schedules, assignments, holidays, and working-day rules.

The Employee module provides employees with access to their assigned schedules and relevant holiday information.

The final model must determine whether working-day configuration belongs directly to organization settings or a separate collection.

## 9. Payroll Collections

These collections support payroll configuration, processing, and employee payslips.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Payroll records | Organization — Payroll domain | Yes | Employee payroll history | Proposed |
| Payroll settings | Organization — Payroll domain | Yes | Organization payroll configuration | Proposed |
| Salary structures | Organization — Payroll domain | Yes | Salary components and structures | Proposed |
| Payroll adjustments | Organization — Payroll domain | Yes | Additional or deducted payroll amounts | Proposed |
| Payslips | Organization — Payroll domain | Yes | Employee payroll statements | Proposed |

The Organization domain owns payroll configuration, processing, records, and payslip generation.

The Employee module provides employees with access to their permitted payroll information and payslips.

The final design must determine whether payroll records and payslips are separate collections or whether payslips are generated from payroll records.

Payroll information must remain private and tenant-isolated.

## 10. Shared Services Collections

These collections support common application services.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Notifications | Shared Services | Context-dependent | Application notifications | Proposed |
| File metadata | Shared Services | Context-dependent | Uploaded file information and ownership | Proposed |
| Audit logs | Shared Services | Context-dependent | Application activity records | Proposed |
| Invitations | Identity Services | Context-dependent | Account activation and invitation workflows | Proposed |
| Password reset records | Identity Services | Context-dependent | Password recovery tokens and workflows | Proposed |

Context-dependent collections must preserve the correct Platform or Organization ownership and authorization context.

Shared services must not create a shared access path to private organization records.

For example, a shared notification service may process notifications for multiple organizations, but each organization must only access its own notifications.

Similarly, a shared file service may manage uploaded files technically, but access must be validated against the owning context and resource.

For context-dependent records, the final design must explicitly identify how the owning context is represented and how cross-context access is prevented.

## 11. Global Reference Collections

These collections may provide common reference information across organizations.

| Collection | Logical owner | Tenant-owned? | Purpose | Status |
|---|---|---|---|---|
| Countries | Platform / Shared Reference | No | Country definitions | Optional |
| Currencies | Platform / Shared Reference | No | Currency definitions | Optional |
| Time zones | Platform / Shared Reference | No | Time zone definitions | Optional |

The final design must determine which reference data is stored in the database and which can be maintained as application-level constants or configuration.

Organization-specific customization must be considered separately.

## 12. Collection Ownership Rules

Every collection must have a clearly documented owner.

The logical owner is responsible for:

- Defining the entity's business purpose.
- Defining its lifecycle.
- Defining its relationships.
- Defining its validation rules.
- Defining who can create, read, update, and archive its records.
- Ensuring the collection follows tenant-isolation requirements.

A shared service may provide technical functionality to a module without becoming the owner of that module's business data.

For example, the shared file service may manage uploaded files technically, while the Organization domain remains responsible for the business rules governing employee documents.

The Employee module may consume employee information and provide self-service operations without becoming the owner of Employee Profile records.

## 13. Tenant Ownership Rules

Every collection must be classified as:

- Platform-owned.
- Organization-owned.
- Shared reference or infrastructure data.

For organization-owned collections:

- Each record must belong to exactly one organization.
- The backend must establish or validate organization ownership.
- Related records must belong to the same organization where required.
- Database operations must enforce tenant scope.
- Files, reports, exports, and background processing must preserve tenant boundaries.
- The final design must identify the organization ownership reference and the constraints required to prevent cross-organization relationships.

For shared collections, the design must document why data is shared and whether it is read-only or customizable.

Context-dependent collections must define how Platform and Organization records are distinguished and protected.

The tenant-owned classification must be reflected in the final collection design, relationships, indexes, and access-control rules.

## 14. Existing Database and Migration Considerations

Some domains may already exist in the current application.

Existing collections must not automatically be copied into the new architecture without review.

For each existing collection, document:

- Current collection name.
- Current structure.
- Existing relationships.
- Current data quality.
- Required changes.
- Migration or backfill requirements.
- Historical data preservation requirements.

Existing attendance information is particularly important because historical records may need to remain accessible after the redesign.

Migration must preserve valid historical information and establish reliable organization ownership.

## 15. Open Design Decisions

The following decisions remain open:

1. Final collection list.
2. Final physical collection names.
3. Whether Platform and Organization Accounts share a physical collection.
4. Whether sessions use one collection or separate context-specific collections.
5. Whether role assignments require a separate collection.
6. Whether Organization roles are customizable.
7. Whether Organization permissions are stored as shared definitions or require additional organization-specific records.
8. Whether organization settings need a dedicated collection.
9. Whether Employee history requires a separate collection.
10. Whether attendance adjustments and review records are separate collections.
11. How leave balances and history are maintained.
12. Whether schedules and working-day settings require separate collections.
13. Whether payroll records and payslips are separate.
14. How file metadata and file ownership are represented.
15. How audit records are separated between Platform and Organization contexts.
16. Which global reference collections are necessary.
17. Which existing collections can be reused, redesigned, merged, or replaced.
18. Whether any future administrative-only Organization Account use case requires accounts without Employee Profiles.

## 16. Approval Criteria

This catalogue can be approved when:

- Every required domain has been identified.
- Every proposed collection has a logical owner.
- Ownership categories are defined.
- Tenant-owned collections are identified.
- Identity and organization relationships follow the approved Identity Model.
- Employee Profile ownership is clearly assigned to the Organization domain.
- The Organization Account-to-Employee Profile relationship is consistently defined.
- The global uniqueness requirement for employee primary phone numbers is documented.
- HR/Admin account access follows the employee-linked Organization Account model.
- The Employee module's role as a consuming employee-facing experience is clear.
- Existing collections have been considered for migration.
- Required relationships and constraints are documented separately.
- The initial collection inventory is ready for detailed ERD and database design.

**Important:** This catalogue is an architectural inventory. It does not define final database schemas, indexes, cardinalities, or implementation authorization rules.