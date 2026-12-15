# Attendance Domain — Database Schema

**Product:** Lead Bangladesh HRMS  
**Status:** Draft — proposed target database design  
**Version:** 1.0  
**Domain:** Attendance  
**Database:** MongoDB  
**ODM:** Mongoose

## 1. Purpose

This document defines the proposed Attendance domain database architecture.

Attendance is an existing core feature of Lead Bangladesh HRMS. The new architecture must preserve the current attendance behavior and production history while providing a structured foundation for future HRMS features.

The Attendance domain is responsible for:

- Employee check-in and check-out records.
- Attendance dates and timezone handling.
- Attendance status calculation.
- Check-in and checkout status.
- Office and remote attendance evidence.
- Employee and administrator attendance actions.
- System-generated attendance actions.
- Automatic checkout.
- Automatic absence marking.
- Attendance review workflows.
- Attendance correction workflows.
- Attendance history and auditability.
- Attendance relationships with Employee, Organization, Scheduling, and Leave domains.

The Attendance domain must not own employee profiles, organization settings, work schedules, holiday definitions, or payroll records.

## 2. Domain Ownership

| Entity | Owning domain | Responsibility |
|---|---|---|
| `attendance_records` | Attendance | Daily employee attendance |
| `attendance_adjustments` | Attendance | Historical attendance corrections |
| `attendance_review_records` | Attendance | Review and approval history |
| `attendance_policy_snapshots` | Attendance | Immutable record of rules applied to an attendance record |
| `attendance_location_events` | Attendance | Optional detailed location evidence |
| `employee_profiles` | Employee | Employee identity |
| `organizations` | Organization | Tenant identity |
| `work_schedules` | Scheduling | Schedule definitions |
| `schedule_assignments` | Scheduling | Employee schedule assignments |
| `organization_holidays` | Scheduling | Organization holidays |
| `work_locations` | Organization | Organization-managed locations |

The final Scheduling schema will define the authoritative schedule and policy configuration structures. Attendance will retain the exact policy values applied to a record so that later configuration changes do not silently rewrite historical results.

## 3. Core Design Decisions

1. Every target Attendance Record belongs to exactly one organization.
2. Every Attendance Record belongs to exactly one Employee Profile.
3. One employee may have at most one daily attendance record per organization-local date.
4. Attendance dates are stored as `YYYY-MM-DD` local calendar dates.
5. Event timestamps are stored as UTC Date values.
6. Each Attendance Record stores the timezone used to determine its attendance date.
7. Attendance records are not physically deleted during ordinary operations.
8. Historical attendance must not be recalculated automatically when attendance rules change.
9. Attendance corrections must preserve the original values and the correction history.
10. Employee, administrator, and system actions must be distinguishable.
11. Automatic checkout must be distinguishable from a manually performed checkout.
12. Automatically checked-out records may require administrative review.
13. Attendance data must remain accessible after an employee becomes inactive or leaves the organization, subject to permissions and retention policy.
14. Employee self-service access is restricted to the authenticated employee's own attendance.
15. All organization-owned attendance queries must be tenant-scoped.

## 4. Collection Overview

| Collection | Purpose |
|---|---|
| `attendance_records` | Main daily attendance record |
| `attendance_adjustments` | Append-only correction history |
| `attendance_review_records` | Review decision history |
| `attendance_policy_snapshots` | Immutable policy values applied to a record |
| `attendance_location_events` | Optional detailed location evidence |

The first three collections form the minimum target attendance foundation. Policy snapshots and detailed location events are proposed supporting structures and must be coordinated with Scheduling and Shared Infrastructure before implementation.

## 5. Attendance Records

### Collection: `attendance_records`

One document represents one employee's attendance for one organization-local calendar date.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Attendance Record identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee Profile |
| `date` | String | Yes | Local attendance date, `YYYY-MM-DD` |
| `timeZone` | String | Yes | IANA timezone used for date calculation |
| `status` | String | Yes | Overall attendance status |
| `checkIn` | Object | No | Check-in information |
| `checkOut` | Object | No | Check-out information |
| `isAutoCheckout` | Boolean | Yes | Whether checkout was system-generated |
| `needsReview` | Boolean | Yes | Whether review is pending |
| `reviewSummary` | Object | No | Current review state and latest review metadata |
| `correctionSummary` | Object | No | Latest correction summary |
| `policySnapshotId` | ObjectId | No | Applied policy snapshot |
| `policySnapshot` | Object | No | Embedded immutable copy of applied rules |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

`employeeProfileId` is the target field name. The existing implementation currently uses `employee`. The migration must preserve the referenced Employee ID where feasible.

### 5.1 Attendance status

Initial values:

- `present`
- `late`
- `absent`

Meaning:

| Status | Meaning |
|---|---|
| `present` | Employee checked in within the configured on-time threshold |
| `late` | Employee checked in after the configured on-time threshold |
| `absent` | No qualifying attendance was recorded by the configured absence cutoff |

The target status vocabulary initially preserves the existing implementation.

Do not add statuses such as `half_day`, `holiday`, or `leave` without an approved business rule and cross-domain design.

A holiday or weekly day off should not automatically create an absence record.

An approved leave record must be integrated with attendance processing through an explicit Leave-domain workflow. The exact precedence between leave and absence is a future cross-domain decision.

### 5.2 Check-in object

Proposed structure:

| Field | Type | Required | Description |
|---|---|---:|---|
| `checkIn.at` | Date | No | UTC check-in timestamp |
| `checkIn.status` | String | No | `on_time`, `late_yellow`, `late_red` |
| `checkIn.reason` | String | No | Late arrival explanation |
| `checkIn.location` | Object | No | Latitude and longitude |
| `checkIn.method` | String | No | `employee`, `admin`, `system` |
| `checkIn.recordedBy` | Object | No | Actor account reference |

The check-in object is absent when no check-in has occurred, including an absence-only record.

### 5.3 Check-in status

Initial values:

- `on_time`
- `late_yellow`
- `late_red`

The applicable thresholds are read from the effective organization attendance configuration.

The existing Lead Bangladesh configuration has historically used:

- On-time until 10:00 AM.
- Yellow late threshold through 10:30 AM.
- Red late threshold from 10:31 AM.
- Late reason required when late.

These are existing known business values, not universal hardcoded values for every organization.

The final configuration and threshold inclusivity must be defined in the Scheduling schema and preserved in the applied policy snapshot.

### 5.4 Checkout object

Proposed structure:

| Field | Type | Required | Description |
|---|---|---:|---|
| `checkOut.at` | Date | No | UTC checkout timestamp |
| `checkOut.status` | String | No | `early`, `normal`, `late` |
| `checkOut.note` | String | No | Checkout explanation |
| `checkOut.reasonType` | String | No | `personal_work`, `work_related` |
| `checkOut.isHardWorking` | Boolean | Yes when checkout exists | Whether late checkout is work-related |
| `checkOut.location` | Object | No | Latitude and longitude |
| `checkOut.method` | String | No | `employee`, `admin`, `system` |
| `checkOut.recordedBy` | Object | No | Actor account reference |

The checkout object is absent if the employee has not checked out.

### 5.5 Checkout status

Initial values:

- `early`
- `normal`
- `late`

The existing implementation selects checkout policy based on employee designation, distinguishing interns from normal employees.

The current schedule configuration includes:

- Intern checkout thresholds.
- Normal employee checkout thresholds.
- Latest permitted checkout time.
- Automatic checkout enablement.
- Automatic checkout time.
- Whether automatic checkout requires review.
- Legacy checkout fields retained for compatibility.

The target design must preserve the applicable policy values on the attendance record.

The exact future relationship between employment type, designation, and shift-based checkout rules must be resolved with Scheduling.

### 5.6 Checkout reason type

Initial values:

- `personal_work`
- `work_related`

The current implementation uses this category for late checkout.

`isHardWorking` is true when the checkout is late and its reason type is `work_related`.

The target model should retain this derived business meaning for compatibility, but the authoritative reason type must remain stored.

## 6. Location Evidence

### Embedded location object

Proposed structure:

| Field | Type | Required | Description |
|---|---|---:|---|
| `latitude` | Number | Yes when location exists | Latitude |
| `longitude` | Number | Yes when location exists | Longitude |

Validation:

- Latitude must be between -90 and 90.
- Longitude must be between -180 and 180.

The existing implementation stores latitude and longitude for check-in and checkout.

The target schema preserves those coordinates.

### 6.1 Location verification

The current application supports:

- Office attendance using the organization office location.
- Remote attendance using the employee's registered home location.
- Organization-configured office radius.
- A remote location radius currently defined as 25 meters.
- Backend distance validation.

Known historical Lead Bangladesh configuration:

- Office latitude: `22.359923`
- Office longitude: `91.82385`
- Office radius: 40 meters.
- Remote radius: 25 meters.

These are existing configuration values and must be verified against the live organization configuration before migration or policy changes.

The Attendance Record must preserve the submitted coordinates. It should also preserve the verification result and the relevant applied location/radius configuration in its policy snapshot or linked evidence record.

Do not treat submitted GPS coordinates as proof that validation succeeded. The backend must perform validation.

### 6.2 Proposed detailed location evidence

Optional collection: `attendance_location_events`

This collection may be used when the product needs detailed evidence beyond the two location objects on the attendance record.

Proposed fields:

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Location event identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `attendanceRecordId` | ObjectId | Yes | Attendance Record |
| `employeeProfileId` | ObjectId | Yes | Employee Profile |
| `eventType` | String | Yes | `check_in`, `check_out` |
| `coordinates` | Object | Yes | Submitted latitude and longitude |
| `accuracyMeters` | Number | No | Reported GPS accuracy, if collected |
| `verificationResult` | String | Yes | `accepted`, `rejected`, `not_required` |
| `verificationReason` | String | No | Validation result explanation |
| `referenceLocationType` | String | No | Office or remote reference |
| `referenceLocation` | Object | No | Applied reference coordinates |
| `allowedRadiusMeters` | Number | No | Applied radius |
| `distanceMeters` | Number | No | Calculated distance |
| `capturedAt` | Date | Yes | Capture timestamp |
| `createdAt` | Date | Yes | Persistence timestamp |

This collection is proposed, not a description of an existing implementation. It must be subject to location privacy, retention, and access policies before activation.

## 7. Attendance Action Methods and Actors

Initial action method values:

- `employee`
- `admin`
- `system`

The target architecture uses separate Platform, Organization, and Employee account types.

The old `admin` actor reference must therefore be replaced by an explicit actor identity structure.

Proposed structure:

| Field | Type | Description |
|---|---|---|
| `accountType` | String | `platform`, `organization`, `employee`, `system` |
| `accountId` | ObjectId/null | Account identifier, when applicable |
| `displayNameSnapshot` | String/null | Optional audit display snapshot |

Rules:

- An employee action is attributed to the authenticated Employee Account.
- An administrator action is attributed to the authenticated Organization Account.
- Platform support access must be explicitly authorized and audited.
- System-generated actions use `accountType: system`.
- A client must never be allowed to choose or impersonate the actor identity.
- The backend derives actor information from authenticated context.

For backward compatibility, the existing `method` values can be retained during migration. The actor account structure is the target model.

## 8. Automatic Checkout

Automatic checkout is a system-generated attendance operation.

When enabled by the applicable policy:

1. The system identifies an attendance record with a check-in and no checkout.
2. It calculates the configured automatic checkout timestamp in the organization's timezone.
3. It records the generated checkout.
4. It marks the checkout method as `system`.
5. It sets `isAutoCheckout` to true.
6. It sets `needsReview` according to the applicable policy.
7. It records a review reason when review is required.

The existing implementation uses the reason:

`Automatically checked out at end of day.`

The target schema must preserve the fact that checkout was automatic even after an administrator reviews or corrects the record.

An automatic checkout must never be represented as a normal employee-submitted checkout.

## 9. Absence Processing

The current implementation supports automatic absence marking.

At the configured cutoff:

- Weekly non-working days are skipped.
- Organization holidays are skipped.
- Active employees are evaluated.
- Employees without an attendance record may receive an `absent` record when automatic absence marking is enabled.
- Employees with an open attendance record may receive automatic checkout when enabled.

The target Attendance domain must continue to support these operations.

Important future integration:

- Leave approvals must be considered before marking an employee absent.
- Employee employment status must be considered.
- Schedule assignment must determine whether the employee was expected to work.
- Historical processing must use the policy effective for the attendance date.

These integrations must be implemented after the Scheduling and Leave domains define their authoritative data.

## 10. Attendance Policy Snapshot

### Purpose

Attendance rules change over time. Historical attendance must retain the rules that were used when the record was created or calculated.

The target model must not recalculate old attendance using the latest schedule configuration.

### Proposed embedded snapshot

`attendance_records.policySnapshot`

Suggested contents:

- Policy version or revision identifier.
- Effective date.
- Timezone.
- Working-day configuration relevant to the date.
- Check-in thresholds.
- Late-reason requirement.
- Checkout thresholds.
- Latest checkout time.
- Automatic checkout settings.
- Absence cutoff.
- Office/remote verification settings.
- Reference location and radius, where relevant.
- Designation or employee classification used to select a checkout policy.

This snapshot should contain only the policy values needed to explain the resulting attendance record.

### Snapshot rules

- Snapshot values are captured at the time of attendance processing.
- Snapshot values are immutable after the attendance record is finalized.
- If an authorized correction requires recalculation, the correction history must explain the change.
- A new organization policy must not rewrite existing snapshots.
- The final schema may use an embedded snapshot or a reference to an immutable snapshot collection. The chosen storage strategy must be coordinated with Scheduling.

## 11. Attendance Adjustments

### Collection: `attendance_adjustments`

Stores correction history separately from the current Attendance Record.

The existing implementation stores a correction reason, timestamp, and administrator reference directly on the Attendance Record. The target design preserves those summary fields for convenient display and introduces a history collection for complete auditability.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Adjustment identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `attendanceRecordId` | ObjectId | Yes | Target Attendance Record |
| `employeeProfileId` | ObjectId | Yes | Related Employee Profile |
| `adjustmentType` | String | Yes | Time correction or data correction |
| `previousValues` | Object | Yes | Values before correction |
| `newValues` | Object | Yes | Corrected values |
| `reason` | String | Yes | Required correction reason |
| `actorAccountType` | String | Yes | Organization or authorized platform actor |
| `actorAccountId` | ObjectId | No | Actor account identifier |
| `createdAt` | Date | Yes | Correction timestamp |

### Adjustment rules

- Every adjustment belongs to one organization and one Attendance Record.
- The Attendance Record must belong to the same organization.
- The related Employee Profile must match the Attendance Record.
- A correction reason is required.
- The previous values must be captured before mutation.
- The new values must be captured after validation.
- Adjustment records must be append-only for normal application workflows.
- A correction must not silently erase evidence of automatic checkout.
- Only authorized users may correct attendance.
- The correction workflow must validate that checkout occurs after check-in and that corrected timestamps belong to the applicable attendance date, unless an explicitly approved exception workflow exists.

## 12. Attendance Reviews

### Collection: `attendance_review_records`

Stores review decisions and review history.

The current implementation supports reviewing automatic checkout records by clearing `needsReview` and recording `reviewedAt` and `reviewedBy`.

The target model expands this into a history of review actions.

### Proposed fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Review record identifier |
| `organizationId` | ObjectId | Yes | Owning organization |
| `attendanceRecordId` | ObjectId | Yes | Attendance Record |
| `employeeProfileId` | ObjectId | Yes | Related Employee Profile |
| `reviewStatus` | String | Yes | `pending`, `reviewed`, `rejected`, `requires_correction` |
| `reviewReason` | String | No | Review explanation |
| `reviewNote` | String | No | Reviewer note |
| `reviewedAt` | Date | No | Review timestamp |
| `reviewerAccountType` | String | No | Organization or authorized platform actor |
| `reviewerAccountId` | ObjectId | No | Reviewer account |
| `createdAt` | Date | Yes | Record creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### Review rules

- One Attendance Record may have multiple review history records.
- Review history must be tenant-scoped.
- The current pending state is summarized on `attendance_records`.
- Every review action must identify the actor and timestamp.
- A reviewed record must not lose its original automatic checkout information.
- Review decisions must not silently change attendance timestamps.
- A correction is a separate operation and must create an Attendance Adjustment.

The final workflow must define which review statuses can transition to other statuses and whether a reviewer may approve their own attendance correction.

## 13. Date and Time Handling

- Attendance `date` uses the organization-local calendar date.
- Attendance timestamps use UTC Date values.
- `timeZone` stores the IANA timezone used for local date and threshold calculation.
- The organization timezone is the authoritative timezone source.
- The current application defaults to `Asia/Dhaka`.
- The timezone used for a historical record must remain unchanged when the organization's timezone is updated.
- Attendance date must be validated as a real calendar date in `YYYY-MM-DD` format.
- A corrected check-in or checkout must be validated against the attendance date and its stored timezone.
- The system must handle daylight-saving transitions correctly for organizations that use timezones with DST.

## 14. Attendance Lifecycle

### Check-in

1. Authenticate the Employee Account or authorized Organization Account.
2. Resolve the Employee Profile from server-side identity or validated organization context.
3. Verify the employee is eligible to record attendance.
4. Resolve the applicable schedule and policy.
5. Determine organization-local date and timezone.
6. Validate working day and holiday.
7. Validate required location evidence.
8. Calculate check-in status.
9. Validate any required late reason.
10. Create one Attendance Record.
11. Save the policy snapshot.

### Checkout

1. Authenticate the actor.
2. Resolve the employee and attendance record.
3. Verify checkout is not already recorded.
4. Validate checkout occurs after check-in.
5. Apply the applicable checkout policy.
6. Validate required note and reason category.
7. Record checkout and action method.
8. Update the record.

### Automatic processing

1. Acquire an organization-scoped processing lock.
2. Determine the applicable organization's local date.
3. Load applicable schedule and policy.
4. Skip non-working days and holidays.
5. Process eligible employees.
6. Automatically check out open records when configured.
7. Mark eligible employees absent when configured.
8. Record processing outcomes and errors.
9. Release the processing lock.

The target processing lock and job execution state should be owned by the Shared Infrastructure or Scheduling job-processing design, rather than becoming an undocumented permanent field on an unrelated entity.

### Review

- Retrieve records requiring review.
- Validate organization ownership.
- Record the review action.
- Update the current review summary.
- Preserve review history.

### Correction

- Retrieve the record using organization scope.
- Capture previous values.
- Validate the proposed values.
- Apply the correction.
- Create an adjustment history record.
- Update correction summary fields.

## 15. Validation and Data Integrity

The backend must validate:

1. Organization exists and is active where required.
2. Employee Profile belongs to the organization.
3. Attendance Record belongs to the organization.
4. One record exists per employee per organization-local date.
5. Date is a valid `YYYY-MM-DD` calendar date.
6. Timezone is a valid IANA timezone.
7. Check-in status is consistent with the applied policy.
8. Checkout occurs after check-in.
9. Checkout status is consistent with the applied policy.
10. Required late arrival reasons are present.
11. Required early/late checkout notes are present.
12. Required late checkout reason category is present.
13. Coordinates are within valid latitude/longitude ranges.
14. Location verification is performed server-side.
15. Automatic checkout is identified as a system action.
16. Attendance review and correction actors are authorized.
17. Related history records belong to the same organization and Attendance Record.
18. Employee self-service is limited to the authenticated employee's records.

MongoDB does not enforce conventional foreign keys. Backend services must enforce all tenant and relationship constraints.

## 16. Index Strategy

### `attendance_records`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, employeeProfileId: 1, date: 1 }` | One daily record per employee |
| `{ organizationId: 1, date: 1, status: 1 }` | Organization daily attendance listing |
| `{ organizationId: 1, needsReview: 1, date: -1 }` | Attendance review queue |
| `{ organizationId: 1, employeeProfileId: 1, date: -1 }` | Employee attendance history |
| `{ organizationId: 1, date: 1, "checkIn.at": 1 }` | Check-in ordering and reporting |
| `{ organizationId: 1, date: 1, "checkOut.at": 1 }` | Checkout reporting |

### `attendance_adjustments`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, attendanceRecordId: 1, createdAt: -1 }` | Correction history |
| `{ organizationId: 1, employeeProfileId: 1, createdAt: -1 }` | Employee correction history |

### `attendance_review_records`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, attendanceRecordId: 1, createdAt: -1 }` | Review history |
| `{ organizationId: 1, reviewStatus: 1, createdAt: -1 }` | Review queue |

### `attendance_location_events`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, attendanceRecordId: 1, capturedAt: -1 }` | Location evidence lookup |

### Index rules

- Unique indexes must be built only after auditing duplicate records.
- Existing records with missing organization IDs must be resolved before enforcing mandatory organization scope.
- Query patterns must be verified against the target API and reporting requirements.
- Avoid unnecessary geospatial indexes unless a real query requires them.
- Do not create an index that assumes all legacy data already satisfies the new schema.

## 17. Existing Implementation Mapping

The current source implementation contains the following main fields in `attendance_records`:

| Existing field | Target field | Migration treatment |
|---|---|---|
| `_id` | `_id` | Preserve |
| `organizationId` | `organizationId` | Preserve; audit missing values |
| `employee` | `employeeProfileId` | Preserve referenced ID where feasible |
| `date` | `date` | Preserve |
| `timeZone` | `timeZone` | Preserve |
| `status` | `status` | Preserve |
| `checkInAt` | `checkIn.at` | Map |
| `checkInStatus` | `checkIn.status` | Map |
| `checkInReason` | `checkIn.reason` | Map |
| `checkInLocation` | `checkIn.location` | Map |
| `checkInMethod` | `checkIn.method` | Map |
| `checkInRecordedBy` | `checkIn.recordedBy` | Map actor through Identity migration |
| `checkOutAt` | `checkOut.at` | Map |
| `checkOutStatus` | `checkOut.status` | Map |
| `checkOutNote` | `checkOut.note` | Map |
| `checkOutReasonType` | `checkOut.reasonType` | Map |
| `isHardWorking` | `checkOut.isHardWorking` | Map |
| `checkOutLocation` | `checkOut.location` | Map |
| `checkOutMethod` | `checkOut.method` | Map |
| `checkOutRecordedBy` | `checkOut.recordedBy` | Map actor through Identity migration |
| `isAutoCheckout` | `isAutoCheckout` | Preserve |
| `needsReview` | `needsReview` | Preserve |
| `reviewReason` | `reviewSummary.reason` | Map |
| `reviewedAt` | `reviewSummary.reviewedAt` | Map |
| `reviewedBy` | `reviewSummary.reviewedBy` | Map actor through Identity migration |
| `correctionReason` | `correctionSummary.reason` | Map |
| `correctedAt` | `correctionSummary.correctedAt` | Map |
| `correctedBy` | `correctionSummary.correctedBy` | Map actor through Identity migration |
| `createdAt` | `createdAt` | Preserve |
| `updatedAt` | `updatedAt` | Preserve |

The target model must also preserve the original legacy document or an auditable migration copy until the migration has been validated.

## 18. Existing Attendance Behavior to Preserve

The following behavior exists in the current implementation and must be regression-tested during migration.

### Daily record

- One attendance record per employee per organization-local date.
- Duplicate daily attendance is rejected.
- A unique compound index currently protects organization, employee, and date when organization ID is present.

### Check-in

- Employee or administrator can record check-in.
- Check-in status is calculated using organization schedule rules.
- Late reason may be required.
- Check-in method is stored.
- Check-in location may be stored.

### Checkout

- Employee or administrator can record checkout.
- Checkout must occur after check-in.
- Checkout window is enforced.
- Early and late checkout require an explanation.
- Late checkout requires a reason category.
- Work-related late checkout sets the hard-working indicator.
- Employee self-service checkout currently enforces a minimum one-hour delay after check-in.

### Location

- Office and remote location validation are separate.
- Office validation uses organization office settings.
- Remote validation uses the employee's registered home location.
- Location validation is performed by the backend.

### Automatic processing

- Organization-local date and timezone are used.
- Weekly days off are skipped.
- Company holidays are skipped.
- Open attendance records may receive automatic checkout.
- Automatic checkout can be flagged for review.
- Missing attendance may be marked absent after the configured cutoff.
- Duplicate absence creation is handled safely.

### Review and correction

- Automatically checked-out records can be reviewed.
- Attendance records can be corrected by authorized administrators.
- Correction requires a reason.
- Corrected checkout must occur after check-in.
- Correction actor and timestamp are stored.

## 19. Migration Plan

The migration must be additive and reversible.

### Phase 1 — Audit

- Count attendance records.
- Count records by organization.
- Identify records without `organizationId`.
- Identify duplicate organization/employee/date records.
- Identify invalid date strings.
- Identify invalid or missing timezones.
- Identify attendance records referencing missing employees.
- Identify records with checkout before check-in.
- Identify records with inconsistent status and timestamps.
- Identify records with automatic checkout and review flags.
- Identify records with correction metadata.
- Identify records with old or missing actor references.

### Phase 2 — Target preparation

- Create target schema and indexes in a non-production environment.
- Prepare legacy-to-target field mapping.
- Define Employee Profile ID mapping.
- Define account actor mapping.
- Define how missing organization IDs will be resolved.
- Define how historical policy snapshots will be reconstructed or marked unavailable.

### Phase 3 — Additive migration

- Back up production data.
- Create new target collections.
- Migrate attendance records while preserving `_id` values where feasible.
- Preserve employee references.
- Map embedded check-in and checkout fields.
- Preserve review and correction summary data.
- Create adjustment history only where the original correction information supports it.
- Do not invent historical review or adjustment events that cannot be reconstructed from source data.

### Phase 4 — Validation

- Compare record counts.
- Compare organization and employee references.
- Compare daily attendance uniqueness.
- Compare check-in and checkout timestamps.
- Compare status values.
- Compare automatic checkout flags.
- Compare review and correction metadata.
- Validate employee attendance history.
- Validate organization daily attendance reports.
- Validate absence and automatic checkout processing.

### Phase 5 — Cutover

- Deploy target-compatible read paths.
- Validate employee self-service.
- Validate organization attendance dashboards.
- Validate review and correction workflows.
- Enable target writes in a controlled rollout.
- Keep legacy data available during the rollback window.

### Phase 6 — Cleanup

- Remove legacy compatibility paths only after production validation.
- Retain backups according to policy.
- Remove old collections only after explicit approval and verified rollback expiry.

## 20. Decisions Still Requiring Confirmation

| ID | Decision | Status |
|---|---|---|
| ATT-DEC-001 | One attendance record per employee per organization-local date | Existing behavior; target approved in principle |
| ATT-DEC-002 | `organizationId` mandatory in target records | Target requirement; legacy backfill required |
| ATT-DEC-003 | Preserve existing status values | Proposed |
| ATT-DEC-004 | Preserve existing check-in and checkout status values | Proposed |
| ATT-DEC-005 | Store applied policy snapshot | Proposed; coordinate with Scheduling |
| ATT-DEC-006 | Separate adjustment history collection | Proposed |
| ATT-DEC-007 | Separate review history collection | Proposed |
| ATT-DEC-008 | Detailed location event collection | Optional; pending privacy and retention design |
| ATT-DEC-009 | Location accuracy capture | Pending frontend and API review |
| ATT-DEC-010 | Leave-aware absence processing | Pending Leave domain |
| ATT-DEC-011 | Schedule assignment-aware attendance | Pending Scheduling domain |
| ATT-DEC-012 | Attendance record retention policy | Pending |
| ATT-DEC-013 | Platform support access to attendance | Pending support-access workflow |
| ATT-DEC-014 | Reviewer self-approval restrictions | Pending authorization workflow |
| ATT-DEC-015 | Policy snapshot storage strategy | Pending Scheduling design |
| ATT-DEC-016 | Correction workflow and allowed historical date changes | Pending approval |

## 21. Approval Criteria

The Attendance schema is ready for implementation planning when:

- The target daily attendance record is approved.
- Employee Profile and Organization relationships are approved.
- Check-in and checkout field structures are approved.
- Attendance status values are approved.
- Policy snapshot ownership and storage are approved.
- Location evidence and privacy rules are approved.
- Automatic checkout and absence processing are approved.
- Review and correction history requirements are approved.
- Tenant isolation requirements are approved.
- Existing attendance migration mapping is validated.
- Duplicate and orphan audit rules are approved.
- Indexes and rollback procedures are reviewed.

**Do not implement the target Attendance schema in production until the Scheduling relationship, policy snapshot strategy, migration mappings, and historical data validation are approved.**