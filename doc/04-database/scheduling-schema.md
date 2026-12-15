# Scheduling & Holiday Schema

**Document:** Scheduling & Holiday Database Schema  
**Version:** 1.0  
**Status:** Draft — Target Database Design  
**Domain:** Scheduling  
**Database:** MongoDB / Mongoose  
**Timezone context:** Organization-specific; existing default is `Asia/Dhaka`

---

## 1. Purpose

This document defines the target database structure for organization work schedules, employee schedule assignments, schedule rule versions, weekly working days, and organization holidays.

The design must support:

- One default work schedule for each organization.
- Optional employee-specific schedule assignments.
- Effective-dated schedule assignments.
- Versioned schedule rules.
- Organization-specific working days and weekly days off.
- Check-in, checkout, and absence rules used by Attendance.
- Automatic checkout and absence processing.
- Organization holidays.
- Historical schedule and rule preservation.
- Safe migration from the existing scheduling implementation.

This is the target design. It does not mean these collections already exist in the current application.

## 2. Existing Implementation Baseline

The current source uses two MongoDB collections:

| Existing collection | Current model | Responsibility |
|---|---|---|
| `company_schedules` | `CompanySchedule` | Organization schedule, working days, check-in rules, checkout rules, absence rules, timezone, and attendance processing state |
| `company_holidays` | `CompanyHoliday` | Organization holidays |

The existing `CompanySchedule` model currently includes:

- `organizationId`
- `key`, currently `"company"`
- `timeZone`
- `workingDays`
- `checkIn`
- `checkOut`
- `absence`
- `lastAttendanceProcessedDate`
- `attendanceProcessingLockToken`
- `attendanceProcessingLockExpiresAt`

The existing schedule defaults include:

- Working days: `[0, 1, 2, 3, 4]` (Sunday through Thursday).
- Office start time: `09:30`.
- On-time cutoff: `10:00`.
- Yellow late cutoff: `10:30`.
- Red late begins: `10:31`.
- Late reason required: `true`.
- Intern early checkout threshold: `17:00`.
- Intern normal checkout threshold: `18:00`.
- Normal employee early checkout threshold: `18:30`.
- Normal employee normal checkout threshold: `19:30`.
- Latest checkout: `23:59`.
- Automatic checkout enabled: `true`.
- Automatic checkout time: `23:59`.
- Automatic checkout review flag: `true`.
- Automatic absence enabled: `true`.
- Absence processing time: `23:59`.

The existing model also retains legacy checkout fields for frontend compatibility. Those fields must be audited and mapped during migration rather than discarded.

The current attendance processor stores its progress and lock state on the schedule document. The target design moves this operational state into a dedicated processing-state collection.

The current implementation does not contain a dedicated employee schedule assignment collection or separate immutable schedule-version collection.

## 3. Design Principles

1. Every target scheduling record belongs to exactly one organization.
2. Organization ownership must be derived from the authenticated server-side context.
3. Client-supplied organization IDs must not be trusted as authorization context.
4. A schedule belongs to one organization.
5. An organization has exactly one active default schedule at a time.
6. An employee may have an effective-dated schedule assignment.
7. When an employee has no applicable assignment, the organization's default schedule applies.
8. Published schedule versions are immutable.
9. Schedule changes create new versions rather than overwriting historical rules.
10. Attendance must resolve the schedule version that applied on the attendance date.
11. Historical attendance must never be silently recalculated because a schedule changes.
12. Operational processing locks and cursors must not be mixed with business schedule configuration.
13. Existing attendance behavior must remain compatible during migration.

## 4. Collection Overview

| Collection | Responsibility |
|---|---|
| `work_schedules` | Schedule identity and organization-level default schedule |
| `work_schedule_versions` | Immutable, effective-dated schedule rules |
| `schedule_assignments` | Employee-specific schedule assignments |
| `organization_holidays` | Organization holiday calendar |
| `schedule_processing_states` | Attendance-processing cursor and lock state |

### 4.1 Collection naming

The target collection names are new architecture names. Existing `company_schedules` and `company_holidays` remain the legacy source collections until their data has been migrated and verified.

## 5. `work_schedules`

### 5.1 Purpose

Stores the identity and configuration status of a work schedule.

A work schedule is a reusable schedule definition within one organization. It is not itself the immutable rule set for a historical date; the rule set is stored in `work_schedule_versions`.

Each organization must have one active default schedule.

The initial implementation should create one default schedule per organization. Additional named schedules may be introduced when employee-specific schedules are needed.

### 5.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Schedule ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Schedule display name |
| `code` | String | No | Optional organization-unique schedule code |
| `description` | String | No | Schedule description |
| `isDefault` | Boolean | Yes | Whether this is the organization's default schedule |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `currentVersionId` | ObjectId | No | Current published schedule version |
| `createdBy` | ObjectId | No | Account that created the schedule |
| `updatedBy` | ObjectId | No | Account that last updated the schedule |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 5.3 Rules

- `organizationId` is mandatory and immutable.
- A schedule cannot be assigned across organizations.
- An organization can have only one active default schedule.
- An inactive or archived schedule cannot receive new assignments.
- A schedule cannot be archived while active assignments still depend on it unless those assignments are ended or moved.
- `currentVersionId` must reference a version belonging to the same schedule and organization.
- The schedule identity document must not store mutable historical rule values directly.

## 6. `work_schedule_versions`

### 6.1 Purpose

Stores immutable versions of schedule rules.

This collection is important because attendance classification depends on the rules that were active on a particular date.

For example, if an organization changes its on-time cutoff from `10:00` to `09:45`, the change must not alter the interpretation of attendance from previous months.

### 6.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Version ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `workScheduleId` | ObjectId | Yes | Parent schedule |
| `versionNumber` | Number | Yes | Sequential version number within the schedule |
| `effectiveFrom` | String | Yes | Inclusive local date, `YYYY-MM-DD` |
| `effectiveTo` | String | No | Exclusive local date, `YYYY-MM-DD` |
| `timeZone` | String | Yes | IANA timezone used by this version |
| `workingDays` | Number[] | Yes | Working weekdays, Sunday = 0 through Saturday = 6 |
| `checkIn` | Object | Yes | Check-in rules |
| `checkOut` | Object | Yes | Checkout rules |
| `absence` | Object | Yes | Absence rules |
| `changeReason` | String | No | Reason for creating the version |
| `publishedBy` | ObjectId | Yes | Account that published the version |
| `publishedAt` | Date | Yes | Publication timestamp |
| `createdAt` | Date | Yes | Creation timestamp |

### 6.3 Effective-date convention

- `effectiveFrom` is inclusive.
- `effectiveTo` is exclusive.
- A version with no `effectiveTo` is open-ended.
- Versions belonging to the same schedule must not have overlapping effective periods.
- A new version must not rewrite a previously published version.
- If a future-dated version is created, the currently applicable version remains valid until the new version's `effectiveFrom`.
- Correcting a historical schedule version requires a controlled administrative process, an audit entry, and an impact assessment. It must not happen through an ordinary schedule update.

### 6.4 `workingDays`

An array of unique integers:

| Value | Weekday |
|---:|---|
| 0 | Sunday |
| 1 | Monday |
| 2 | Tuesday |
| 3 | Wednesday |
| 4 | Thursday |
| 5 | Friday |
| 6 | Saturday |

Existing default: `[0, 1, 2, 3, 4]`.

At least one working day is required.

### 6.5 `checkIn`

| Field | Type | Required | Description |
|---|---|---:|---|
| `officeStartTime` | String | Yes | Scheduled office start time, `HH:mm` |
| `onTimeUntil` | String | Yes | Latest on-time check-in |
| `yellowLateUntil` | String | Yes | End of yellow-late period |
| `redLateFrom` | String | Yes | Beginning of red-late period |
| `lateReasonRequired` | Boolean | Yes | Whether a late reason is required |

Initial migration defaults must preserve the existing values:

```json
{
  "officeStartTime": "09:30",
  "onTimeUntil": "10:00",
  "yellowLateUntil": "10:30",
  "redLateFrom": "10:31",
  "lateReasonRequired": true
}
```

The exact boundary comparisons must preserve the existing Attendance service behavior. Do not change inclusive/exclusive threshold semantics as part of schema migration.

### 6.6 `checkOut`

The current application distinguishes checkout policies for interns and normal employees. The target schema preserves that distinction initially.

| Field | Type | Required | Description |
|---|---|---:|---|
| `intern.earlyCheckoutBefore` | String | Yes | Intern early-checkout threshold |
| `intern.normalCheckoutUntil` | String | Yes | End of normal intern checkout period |
| `normalEmployee.earlyCheckoutBefore` | String | Yes | Normal employee early-checkout threshold |
| `normalEmployee.normalCheckoutUntil` | String | Yes | End of normal employee checkout period |
| `latestCheckoutTime` | String | Yes | Latest accepted checkout time |
| `autoCheckoutEnabled` | Boolean | Yes | Enables automatic checkout |
| `autoCheckoutTime` | String | Yes | Automatic checkout time |
| `flagAutoCheckoutForReview` | Boolean | Yes | Whether automatic checkout requires review |
| `noteRequiredAfter` | String | No | Legacy compatibility threshold; retain until old behavior is fully mapped |

Initial migration values:

```json
{
  "intern": {
    "earlyCheckoutBefore": "17:00",
    "normalCheckoutUntil": "18:00"
  },
  "normalEmployee": {
    "earlyCheckoutBefore": "18:30",
    "normalCheckoutUntil": "19:30"
  },
  "latestCheckoutTime": "23:59",
  "autoCheckoutEnabled": true,
  "autoCheckoutTime": "23:59",
  "flagAutoCheckoutForReview": true,
  "noteRequiredAfter": "19:00"
}
```

The existing implementation uses employee designation to select the intern or normal employee policy. The initial migration must preserve that selection behavior. A future employee classification model may replace designation-based selection after a separate approved change.

The legacy top-level fields `earlyCheckoutBefore` and `normalCheckoutUntil` must be audited against old documents and frontend usage. Do not map them blindly over the nested policy values.

### 6.7 `absence`

| Field | Type | Required | Description |
|---|---|---:|---|
| `autoMarkAbsent` | Boolean | Yes | Enables automatic absence marking |
| `markAbsentAfter` | String | Yes | Local time after which absence processing may occur |

Initial migration defaults:

```json
{
  "autoMarkAbsent": true,
  "markAbsentAfter": "23:59"
}
```

Absence processing must skip non-working days and organization holidays. It must not create duplicate attendance records.

### 6.8 Timezone

The current application uses the organization's configured timezone as the authoritative timezone during attendance processing, with `Asia/Dhaka` as the application fallback.

The target version stores the effective timezone so that a later organization timezone change does not silently change historical schedule interpretation.

- Use valid IANA timezone identifiers.
- New versions must capture the timezone intended for their effective period.
- The migration must populate the timezone from the organization's current settings.
- A timezone change must be handled through a controlled effective-dated change.
- Attendance records must retain the timezone used when the record was created.

## 7. `schedule_assignments`

### 7.1 Purpose

Assigns a work schedule to an employee for a defined period.

The organization default schedule applies when no employee-specific assignment is effective for the requested date.

This avoids requiring a separate assignment record for every employee during the initial migration.

### 7.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Assignment ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee receiving the schedule |
| `workScheduleId` | ObjectId | Yes | Assigned schedule |
| `effectiveFrom` | String | Yes | Inclusive local date, `YYYY-MM-DD` |
| `effectiveTo` | String | No | Exclusive local date, `YYYY-MM-DD` |
| `status` | String | Yes | `active`, `ended`, or `cancelled` |
| `assignmentReason` | String | No | Reason for assignment or change |
| `assignedBy` | ObjectId | Yes | Account that made the assignment |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 7.3 Assignment rules

- Employee profile and schedule must belong to the same organization.
- An employee may have only one effective schedule assignment for a given date.
- Assignment date ranges must not overlap for the same employee.
- `effectiveFrom` is inclusive.
- `effectiveTo` is exclusive.
- An ended assignment remains available for historical queries.
- An assignment must not be physically deleted when it has affected attendance.
- The assigned schedule must be active when the assignment is created.
- The system resolves the schedule version effective on the requested attendance date.
- If no employee assignment applies, resolve the organization's default schedule.
- The default schedule must always have an applicable published version for the date being processed.

### 7.4 Schedule resolution order

For an organization, employee, and local date:

1. Validate that the employee belongs to the organization.
2. Find an active assignment whose effective date range includes the date.
3. If one exists, use its `workScheduleId`.
4. If none exists, use the organization's active default schedule.
5. Find the schedule version whose effective date range includes the date.
6. Use that version's timezone, working days, check-in rules, checkout rules, and absence rules.
7. Persist the resolved schedule and version references with the attendance record or its immutable policy snapshot.

If multiple matching assignments or schedule versions are found, treat the data as invalid and raise an operational error. Do not choose an arbitrary record.

## 8. `organization_holidays`

### 8.1 Purpose

Stores the holiday calendar for one organization.

The target collection replaces the legacy `company_holidays` collection after migration.

### 8.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Holiday ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `date` | String | Yes | Holiday date, `YYYY-MM-DD` |
| `name` | String | Yes | Holiday name |
| `description` | String | No | Additional information |
| `status` | String | Yes | `active` or `cancelled` |
| `createdBy` | ObjectId | Yes | Account that created the holiday |
| `updatedBy` | ObjectId | No | Account that last updated the holiday |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 8.3 Rules

- Organization ID is mandatory and immutable.
- Date must be a valid calendar date in `YYYY-MM-DD` format.
- One organization cannot have two active full-day holiday records for the same date.
- Different organizations may have holidays on the same date.
- Holiday queries must always be organization-scoped.
- Cancelled holidays remain in the database for audit/history.
- The initial implementation supports full-day holidays only.
- Half-day holidays, recurring holiday rules, and employee-group-specific holidays are not included until separately approved.

## 9. `schedule_processing_states`

### 9.1 Purpose

Stores operational state for scheduled attendance processing.

The current implementation stores this state on `company_schedules`. The target design separates operational processing state from business schedule configuration.

### 9.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Processing-state ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `processorKey` | String | Yes | Processing task identifier, initially `attendance_daily` |
| `lastProcessedDate` | String | No | Last successfully processed local date |
| `lockToken` | String | No | Current processing lock token |
| `lockExpiresAt` | Date | No | Lock expiration |
| `lastStartedAt` | Date | No | Last processing start |
| `lastCompletedAt` | Date | No | Last successful completion |
| `lastErrorAt` | Date | No | Last failure timestamp |
| `lastErrorCode` | String | No | Safe operational error code |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 9.3 Rules

- One processing-state document per organization and processor key.
- Processing locks must be acquired atomically.
- An expired lock may be acquired by another worker.
- A worker must verify that it still owns the lock before saving progress.
- Progress advances only after the corresponding local date has been processed successfully.
- A failed date must remain eligible for retry.
- The processing state must not be used as the source of business schedule rules.
- Processing must be idempotent and must not create duplicate attendance records.

## 10. Schedule and Attendance Integration

Scheduling owns the rules. Attendance owns attendance records and attendance decisions.

The Scheduling domain provides Attendance with:

- Effective work schedule.
- Effective schedule version.
- Organization timezone for the relevant date.
- Working-day status.
- Check-in thresholds.
- Checkout thresholds.
- Automatic checkout configuration.
- Absence processing configuration.
- Holiday status.

Attendance owns:

- Check-in and checkout events.
- Attendance status.
- Late classification.
- Checkout classification.
- Attendance review.
- Attendance corrections.
- Attendance history.

### 10.1 Required attendance references

The target `attendance_records` design should retain:

- `organizationId`
- `employeeProfileId`
- `workScheduleId` (resolved schedule)
- `workScheduleVersionId` (resolved version)
- `date`
- `timeZone`
- Immutable policy snapshot or equivalent immutable reference.

The final attendance schema must be reconciled with this document before implementation.

### 10.2 Historical accuracy

A schedule update must not change the rules applied to an existing attendance record.

When an attendance record is created, it must retain enough information to explain why it was classified as on-time, late, early checkout, normal checkout, late checkout, or absent.

The preferred target is to store the resolved schedule-version reference and a self-contained immutable policy snapshot on the attendance record. The exact storage choice must be finalized jointly with the Attendance domain before implementation.

## 11. Validation Requirements

### 11.1 Time validation

All schedule times use 24-hour `HH:mm` format.

Examples:

- `09:30`
- `10:00`
- `17:00`
- `23:59`

Invalid examples:

- `24:00`
- `9:30`
- `10:75`

### 11.2 Rule consistency

Validate the logical order of configured thresholds.

Examples of required checks:

- `officeStartTime` must not be later than `onTimeUntil`.
- `onTimeUntil` must not be later than `yellowLateUntil`.
- `redLateFrom` must be consistent with the yellow-late boundary.
- Intern early checkout threshold must not be later than the normal checkout end.
- Normal employee early checkout threshold must not be later than the normal checkout end.
- Automatic checkout time must not exceed the latest permitted checkout time.
- Absence processing time must be valid for the schedule timezone.

Boundary behavior must remain compatible with the current Attendance service. Any change to threshold comparison semantics requires a separate product decision and tests.

### 11.3 Date validation

All effective dates and holiday dates use `YYYY-MM-DD`.

Validate actual calendar dates, not only string format.

### 11.4 Reference validation

Every referenced schedule, version, employee, and organization must belong to the same organization.

MongoDB references alone do not enforce tenant isolation. The service layer must validate these relationships.

## 12. Index Strategy

The following indexes are the initial target. Verify actual MongoDB version and existing index state before deployment.

### 12.1 `work_schedules`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, status: 1 }` | List schedules by organization and status |
| Unique partial `{ organizationId: 1 }` where `isDefault: true` and `status: "active"` | One active default schedule per organization |
| Unique partial `{ organizationId: 1, code: 1 }` where code exists | Optional organization-unique code |

### 12.2 `work_schedule_versions`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, workScheduleId: 1, effectiveFrom: 1 }` | Resolve versions by schedule and date |
| Unique `{ organizationId: 1, workScheduleId: 1, versionNumber: 1 }` | Unique version sequence |
| `{ organizationId: 1, workScheduleId: 1, effectiveTo: 1 }` | Effective-period checks and history |

Overlapping effective periods require service-level validation. A normal unique index cannot prevent arbitrary date-range overlap.

### 12.3 `schedule_assignments`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, employeeProfileId: 1, effectiveFrom: 1 }` | Resolve employee schedule |
| `{ organizationId: 1, workScheduleId: 1, status: 1 }` | List assignments by schedule |
| `{ organizationId: 1, employeeProfileId: 1, status: 1 }` | List employee assignments |

Overlapping assignment periods must be prevented through transactional or otherwise concurrency-safe service validation. A simple unique index on employee and start date is not sufficient to prevent all date-range overlaps.

### 12.4 `organization_holidays`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, date: 1 }` for active holidays | One active full-day holiday per organization and date |
| `{ organizationId: 1, date: 1, status: 1 }` | Organization holiday calendar queries |

### 12.5 `schedule_processing_states`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, processorKey: 1 }` | One processor state per organization and task |
| `{ lockExpiresAt: 1 }` | Operational lock monitoring |

## 13. Domain Ownership and Access

| Operation | Owner |
|---|---|
| Create or update a work schedule | Organization Owner/Admin/authorized HR |
| Publish a schedule version | Organization Owner/Admin/authorized HR |
| Assign an employee schedule | Organization Owner/Admin/authorized HR |
| View organization schedule | Authorized organization account |
| View own schedule | Employee Account, own employee profile only |
| Manage organization holidays | Organization Owner/Admin/authorized HR |
| Process attendance dates | Trusted system worker |
| Change processing locks | Trusted system worker only |

All operations must enforce organization scope and permission checks.

An Employee Account may view its own effective schedule but cannot modify organization schedules, assignments, or holidays.

## 14. Migration from Existing Collections

### 14.1 Source-to-target mapping

| Existing source | Target |
|---|---|
| `company_schedules` | `work_schedules` |
| Embedded `workingDays` | `work_schedule_versions.workingDays` |
| Embedded `checkIn` | `work_schedule_versions.checkIn` |
| Embedded `checkOut` | `work_schedule_versions.checkOut` |
| Embedded `absence` | `work_schedule_versions.absence` |
| Existing schedule timezone | `work_schedule_versions.timeZone` |
| `lastAttendanceProcessedDate` | `schedule_processing_states.lastProcessedDate` |
| `attendanceProcessingLockToken` | `schedule_processing_states.lockToken` |
| `attendanceProcessingLockExpiresAt` | `schedule_processing_states.lockExpiresAt` |
| `company_holidays` | `organization_holidays` |

### 14.2 Migration requirements

1. Back up the existing collections.
2. Record document counts and organization counts.
3. Identify documents with missing or invalid organization IDs.
4. Identify duplicate organization schedule keys.
5. Audit legacy checkout fields and frontend dependencies.
6. Create one target default schedule for each valid organization schedule.
7. Create an initial immutable version using the existing rules.
8. Use the organization's configured timezone as the initial version timezone.
9. Preserve the existing working days and all configured thresholds.
10. Move attendance processing cursor and lock state into `schedule_processing_states`.
11. Migrate holidays while preserving their dates, names, descriptions, creator references, and timestamps where available.
12. Validate source-to-target counts and rule equivalence.
13. Confirm Attendance resolves the same effective rules after migration.
14. Do not delete legacy collections until cutover and rollback windows are complete.

### 14.3 Employee assignments during migration

The existing application has one organization-level company schedule and no employee-specific schedule assignment model.

Therefore:

- Do not invent historical employee-specific assignments.
- The migrated organization schedule becomes the default schedule.
- Existing employees use that default through fallback resolution.
- Create employee-specific assignments only when an authorized user explicitly assigns a different schedule.
- If later requirements need assignment history before migration, treat it as a separate data-recovery task.

### 14.4 Attendance compatibility

Before cutover, compare old and new schedule resolution for representative historical and current dates.

Verify:

- Working-day calculations.
- Holiday exclusion.
- Check-in classification.
- Intern checkout classification.
- Normal employee checkout classification.
- Automatic checkout behavior.
- Absence processing cutoff.
- Organization timezone handling.
- Processing cursor recovery and lock behavior.

Do not run old and new processors concurrently against the same attendance dates unless an explicit idempotent cutover strategy has been tested.

## 15. Initial Implementation Scope

The initial Scheduling domain should include:

- Organization default schedule.
- Named work schedules.
- Immutable schedule versions.
- Employee-specific effective-dated schedule assignments.
- Weekly working days.
- Check-in rules.
- Checkout rules.
- Absence rules.
- Organization timezone handling.
- Full-day organization holidays.
- Attendance processing state.

The initial version does not include:

- Multiple shifts per day.
- Overnight shifts.
- Rotating shift patterns.
- Employee shift bidding.
- Recurring holiday rules.
- Half-day holidays.
- Public holiday synchronization services.
- Department-specific schedule policies.
- Complex overtime rules.
- Payroll calculations.

These can be added through later schema versions when requirements are approved.

## 16. Open Decisions

| ID | Decision | Status |
|---|---|---|
| SCH-DEC-001 | One default schedule per organization | Proposed |
| SCH-DEC-002 | Employee-specific schedules override the default schedule | Proposed |
| SCH-DEC-003 | Schedule versions are immutable and effective-dated | Proposed |
| SCH-DEC-004 | Effective date ranges use inclusive start and exclusive end | Proposed |
| SCH-DEC-005 | Initial schedules retain intern and normal employee checkout policies | Proposed |
| SCH-DEC-006 | Full-day holidays only in initial version | Proposed |
| SCH-DEC-007 | No shift-template collection in initial version | Proposed |
| SCH-DEC-008 | Schedule processing state is stored separately from schedule configuration | Proposed |
| SCH-DEC-009 | Attendance stores resolved schedule version and immutable rule snapshot | Pending joint Attendance/Scheduling approval |
| SCH-DEC-010 | Organization timezone changes create effective-dated schedule behavior | Pending confirmation |
| SCH-DEC-011 | Department-specific or designation-specific schedules | Deferred |
| SCH-DEC-012 | Multiple and overnight shifts | Deferred |

## 17. Approval Criteria

This document is ready for approval when:

- Collection responsibilities are understood.
- Default schedule behavior is accepted.
- Employee assignment fallback behavior is accepted.
- Schedule versioning and effective-date rules are accepted.
- Existing attendance thresholds are preserved.
- Holiday behavior is defined.
- Processing state is separated from business configuration.
- Attendance integration is agreed.
- Migration mapping is reviewed against production data before execution.

**Important:** This is a target schema proposal. No production database migration or application code change is authorized by this document alone.