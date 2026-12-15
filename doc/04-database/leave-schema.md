# Leave Management Database Schema

**Document:** Leave Management Database Schema  
**Version:** 1.0  
**Status:** Draft — Target Database Design  
**Domain:** Leave Management  
**Database:** MongoDB / Mongoose  
**Currency:** Not applicable  
**Date and timezone:** Organization-local dates using the applicable schedule timezone

---

## 1. Purpose

This document defines the target database structure for employee leave management.

The Leave domain supports:

- Organization-defined leave types.
- Leave policies and effective-dated policy versions.
- Employee leave entitlements and balances.
- Employee leave requests.
- HR/Admin approval and rejection.
- Leave balance reservations.
- Leave credits, debits, reversals, and adjustments.
- Leave history and approval audit trail.
- Integration with Employee, Organization, Scheduling, Holiday, and Attendance domains.

The initial workflow is:

**Employee submits leave request → authorized HR/Admin reviews → request is approved or rejected.**

This is a target schema proposal. It does not claim that Leave collections or functionality currently exist in the uploaded source code.

## 2. Domain Boundaries

The Leave domain owns:

- Leave types.
- Leave policies and policy versions.
- Employee leave balances.
- Leave requests.
- Leave approval history.
- Leave balance transactions.
- Leave calculations and reservations.

Other domains remain responsible for their own data:

| Domain | Responsibility |
|---|---|
| Identity | Employee Account authentication and account status |
| Employee | Employee Profile and employment status |
| Organization | Organization ownership, roles, and permissions |
| Scheduling | Work schedules, employee schedule assignments, working days |
| Scheduling | Organization holidays |
| Attendance | Attendance records and attendance classification |
| Leave | Leave requests, approvals, balances, and transactions |

The Leave domain must not create a second Employee Profile or maintain its own copy of organization membership.

## 3. Design Principles

1. Every leave record belongs to exactly one organization.
2. Every employee leave record references an `employeeProfileId`.
3. The referenced employee must belong to the same organization.
4. Employee Accounts may submit and view leave requests only for their linked Employee Profile.
5. Organization Accounts require explicit leave permissions to manage leave data.
6. Initial organization roles remain `owner`, `admin`, and `hr`.
7. An organization role does not automatically grant every leave permission.
8. Leave policies and published policy versions must preserve historical rules.
9. Leave balances must be explainable through transaction history.
10. Balance updates and request state transitions must be concurrency-safe.
11. A request must not be approved twice or consume balance twice.
12. Rejected or withdrawn requests must release any active reservation.
13. Leave calculations must use the applicable work schedule and holiday calendar.
14. Historical approved leave must not be silently recalculated when a policy, schedule, or holiday changes.
15. All service queries must enforce organization scope.

## 4. Collection Overview

| Collection | Responsibility |
|---|---|
| `leave_types` | Organization-defined leave categories |
| `leave_policies` | Leave policy identity and configuration status |
| `leave_policy_versions` | Immutable, effective-dated entitlement and calculation rules |
| `leave_balances` | Current employee leave balance projection |
| `leave_requests` | Employee leave applications and workflow state |
| `leave_transactions` | Append-only leave balance ledger |
| `leave_approval_records` | Append-only approval, rejection, and workflow history |

## 5. `leave_types`

### 5.1 Purpose

Defines the leave categories available within an organization.

Examples may include:

- Annual Leave.
- Sick Leave.
- Casual Leave.
- Unpaid Leave.
- Maternity Leave.
- Paternity Leave.
- Other organization-defined leave types.

These are examples, not mandatory default entitlements. The organization configures which leave types are enabled.

### 5.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Leave type ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Display name |
| `code` | String | Yes | Organization-unique code |
| `description` | String | No | Description |
| `isPaid` | Boolean | Yes | Whether this leave is paid |
| `unit` | String | Yes | Initial supported values: `day`, `half_day` |
| `requiresApproval` | Boolean | Yes | Whether an approval is required |
| `requiresDocument` | Boolean | Yes | Whether supporting documentation is required |
| `documentRequirementAfterDays` | Number | No | Optional threshold for requiring documentation |
| `allowNegativeBalance` | Boolean | Yes | Whether policy permits a negative balance |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `createdBy` | ObjectId | Yes | Creating account |
| `updatedBy` | ObjectId | No | Last updating account |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 5.3 Rules

- `organizationId` is mandatory and immutable.
- `code` must be unique within an organization.
- An inactive leave type cannot be selected for a new request.
- Historical requests must retain their leave type reference and name/code snapshot.
- Changing a leave type must not rewrite old requests or transactions.
- A leave type cannot be physically deleted after it has been used.
- `unit` is limited to `day` and `half_day` in the initial version.
- Hour-based leave is deferred.
- `requiresDocument` and `documentRequirementAfterDays` must be validated together.
- `isPaid` determines the leave's paid/unpaid classification; payroll remains responsible for actual payroll calculations.

## 6. `leave_policies`

### 6.1 Purpose

Stores the identity and lifecycle of an organization's leave policy.

A policy defines how a leave type is granted, accrued, carried forward, consumed, and expired.

The policy identity is separate from its immutable rule versions.

### 6.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Policy ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `leaveTypeId` | ObjectId | Yes | Related leave type |
| `name` | String | Yes | Policy name |
| `description` | String | No | Policy description |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `currentVersionId` | ObjectId | No | Current published version |
| `createdBy` | ObjectId | Yes | Creating account |
| `updatedBy` | ObjectId | No | Last updating account |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 6.3 Rules

- A policy and its leave type must belong to the same organization.
- A policy cannot be assigned to an employee in another organization.
- A policy must have at least one published version before it can be used.
- A policy may be inactive without deleting its historical versions.
- The policy identity document must not be the authoritative source for historical entitlement calculations.

## 7. `leave_policy_versions`

### 7.1 Purpose

Stores immutable, effective-dated leave policy rules.

A policy change creates a new version. It must not overwrite the rules used to calculate previous balances or approved requests.

### 7.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Policy version ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `leavePolicyId` | ObjectId | Yes | Parent policy |
| `versionNumber` | Number | Yes | Sequential version number |
| `effectiveFrom` | String | Yes | Inclusive local date, `YYYY-MM-DD` |
| `effectiveTo` | String | No | Exclusive local date, `YYYY-MM-DD` |
| `entitlement` | Object | Yes | Entitlement configuration |
| `accrual` | Object | Yes | Accrual configuration |
| `carryForward` | Object | Yes | Carry-forward configuration |
| `eligibility` | Object | Yes | Eligibility rules |
| `consumption` | Object | Yes | Leave consumption rules |
| `expiry` | Object | Yes | Expiry configuration |
| `changeReason` | String | No | Reason for the new version |
| `publishedBy` | ObjectId | Yes | Publishing account |
| `publishedAt` | Date | Yes | Publication timestamp |
| `createdAt` | Date | Yes | Creation timestamp |

### 7.3 `entitlement`

| Field | Type | Required | Description |
|---|---|---:|---|
| `grantType` | String | Yes | `fixed`, `accrual`, or `unlimited` |
| `annualEntitlement` | Number | Conditional | Annual entitlement amount |
| `maximumBalance` | Number | No | Maximum accumulated balance |
| `prorateForNewEmployees` | Boolean | Yes | Whether initial entitlement is prorated |
| `prorationMethod` | String | No | Approved proration method |

### 7.4 `accrual`

| Field | Type | Required | Description |
|---|---|---:|---|
| `enabled` | Boolean | Yes | Enables periodic accrual |
| `frequency` | String | Conditional | `monthly`, `quarterly`, or `annually` |
| `amountPerPeriod` | Number | Conditional | Amount granted each period |
| `startRule` | String | No | When accrual starts |
| `roundingMode` | String | No | Configured rounding method |

If `grantType` is `fixed`, periodic accrual may be disabled. If it is `accrual`, a valid frequency and amount are required.

### 7.5 `carryForward`

| Field | Type | Required | Description |
|---|---|---:|---|
| `enabled` | Boolean | Yes | Whether unused balance carries forward |
| `maximumDays` | Number | Conditional | Maximum carry-forward amount |
| `expiryEnabled` | Boolean | Yes | Whether carried balance expires |
| `expiryAfterDays` | Number | No | Expiry interval, when applicable |

### 7.6 `eligibility`

| Field | Type | Required | Description |
|---|---|---:|---|
| `minimumServiceDays` | Number | Yes | Minimum service period |
| `employmentTypes` | String[] | No | Allowed employment types |
| `probationEligible` | Boolean | Yes | Whether employees on probation qualify |
| `minimumRequestNoticeDays` | Number | Yes | Minimum advance notice |
| `maximumConsecutiveDays` | Number | No | Maximum consecutive leave duration |

The service must validate employment status and relevant dates against the Employee domain.

### 7.7 `consumption`

| Field | Type | Required | Description |
|---|---|---:|---|
| `countWeeklyDaysOff` | Boolean | Yes | Whether weekly non-working days consume leave |
| `countOrganizationHolidays` | Boolean | Yes | Whether organization holidays consume leave |
| `allowHalfDay` | Boolean | Yes | Whether half-day requests are permitted |
| `allowBackdatedRequests` | Boolean | Yes | Whether past-date applications are permitted |
| `maximumBackdateDays` | Number | No | Backdating limit |

The initial recommended behavior is to exclude weekly days off and full-day organization holidays from chargeable leave days. The exact policy behavior must be confirmed before implementation.

### 7.8 `expiry`

| Field | Type | Required | Description |
|---|---|---:|---|
| `enabled` | Boolean | Yes | Whether unused entitlement expires |
| `expiryRule` | String | No | Configured expiry rule |
| `expiryDate` | String | No | Explicit expiry date when applicable |

### 7.9 Policy version rules

- Effective start is inclusive.
- Effective end is exclusive.
- Versions for the same policy must not overlap.
- Published versions are immutable.
- Future-dated versions may be published without changing the current active version.
- A policy version used by a balance or request must remain available for historical audit.
- Changing entitlement rules must not silently modify existing transactions.
- Changes to eligibility or consumption rules must be evaluated before applying them to existing employees.

## 8. `leave_balances`

### 8.1 Purpose

Stores the current balance projection for an employee and leave type for a defined leave year or entitlement period.

This collection is optimized for balance queries. The authoritative audit history is `leave_transactions`.

### 8.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Balance ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `leaveTypeId` | ObjectId | Yes | Leave type |
| `leavePolicyId` | ObjectId | Yes | Applied policy |
| `leavePolicyVersionId` | ObjectId | Yes | Policy version |
| `periodStart` | String | Yes | Inclusive period start |
| `periodEnd` | String | Yes | Exclusive period end |
| `openingBalance` | Number | Yes | Opening balance |
| `carriedForward` | Number | Yes | Carried-forward amount |
| `credited` | Number | Yes | Total credits in the period |
| `used` | Number | Yes | Approved leave consumed |
| `reserved` | Number | Yes | Pending request reservations |
| `expired` | Number | Yes | Expired balance |
| `adjusted` | Number | Yes | Net manual adjustments |
| `available` | Number | Yes | Current available balance |
| `status` | String | Yes | `active`, `closed`, or `archived` |
| `lastTransactionAt` | Date | No | Most recent transaction timestamp |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 8.3 Balance calculation

The service must maintain a consistent projection.

Conceptually:

```text
available =
    openingBalance
  + carriedForward
  + credited
  + adjusted
  - used
  - reserved
  - expired
```

The balance projection must be updated atomically with its corresponding transaction.

The application must not independently change `available` without recording the corresponding transaction.

### 8.4 Rules

- One balance document per organization, employee, leave type, and entitlement period.
- Employee and leave type must belong to the same organization.
- The applied policy version must belong to the referenced policy.
- A balance must not be reused for a different employee or leave type.
- Closed periods must not receive ordinary accrual transactions.
- Corrections to closed periods require an authorized adjustment workflow.
- Negative balances are allowed only when the applied leave type/policy permits them.
- A pending request reservation reduces available balance but does not count as consumed leave.
- Approval converts the reservation into used balance.
- Rejection or withdrawal releases the reservation.

## 9. `leave_requests`

### 9.1 Purpose

Stores employee leave applications and their current workflow state.

### 9.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Request ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Requesting employee |
| `leaveTypeId` | ObjectId | Yes | Requested leave type |
| `leavePolicyId` | ObjectId | Yes | Applied policy |
| `leavePolicyVersionId` | ObjectId | Yes | Applied policy version |
| `leaveBalanceId` | ObjectId | No | Related balance when applicable |
| `startDate` | String | Yes | Inclusive leave start date |
| `endDate` | String | Yes | Inclusive leave end date |
| `duration` | Object | Yes | Requested and calculated duration |
| `reason` | String | Yes | Employee's reason |
| `attachments` | Object[] | No | Supporting document references |
| `status` | String | Yes | Request workflow status |
| `submittedAt` | Date | Yes | Submission timestamp |
| `decidedAt` | Date | No | Final decision timestamp |
| `withdrawnAt` | Date | No | Withdrawal timestamp |
| `employeeNote` | String | No | Employee note |
| `decisionNote` | String | No | HR/Admin decision note |
| `scheduleSnapshot` | Object | Yes | Schedule and holiday calculation evidence |
| `leaveTypeSnapshot` | Object | Yes | Historical leave type details |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Last update timestamp |

### 9.3 Duration object

| Field | Type | Required | Description |
|---|---|---:|---|
| `unit` | String | Yes | `day` or `half_day` |
| `requestedDays` | Number | Yes | Calendar-day span requested |
| `chargeableDays` | Number | Yes | Amount deducted from balance |
| `excludedWeeklyDays` | Number | Yes | Weekly non-working days excluded |
| `excludedHolidays` | Number | Yes | Holidays excluded |
| `reservedDays` | Number | Yes | Amount reserved while pending |

The calculation must be deterministic and stored at submission time.

For half-day requests, the request must identify the applicable date and half-day period. The exact representation must be finalized before implementation.

### 9.4 Schedule snapshot

The schedule snapshot records the inputs used to calculate the requested leave duration.

It should include:

- Timezone.
- Relevant work schedule ID.
- Relevant schedule version ID or versions.
- Working-day configuration.
- Holiday dates excluded from the calculation.
- Calculation timestamp.
- Calculation rule version.

For a date range spanning multiple schedule versions, preserve the applicable version references for the affected date segments rather than assuming one schedule version applies to the entire request.

### 9.5 Request status

Initial statuses:

| Status | Description |
|---|---|
| `draft` | Request not submitted |
| `pending` | Submitted and awaiting review |
| `approved` | Approved by authorized reviewer |
| `rejected` | Rejected by authorized reviewer |
| `withdrawn` | Withdrawn by employee before final decision |
| `cancelled` | Cancelled after submission or approval through an authorized workflow |

### 9.6 Workflow rules

- Employee Account can create requests only for its linked Employee Profile.
- Organization Account can create a request on behalf of an employee only if explicitly authorized.
- A submitted request must reserve its chargeable balance when balance reservation applies.
- The request cannot be approved if the reservation or balance validation fails.
- Approval must be an atomic state transition.
- Rejection releases the reservation.
- Employee withdrawal of a pending request releases the reservation.
- Cancellation of approved leave requires a controlled reversal transaction.
- A final decision cannot be overwritten by another reviewer.
- A decision must create an approval record.
- A request must not overlap another active request for the same employee unless a future policy explicitly supports overlapping leave categories.
- A request must be validated against employment dates and applicable leave policy.
- Backdated requests must follow the policy's backdating configuration.
- Attachments must be stored through the shared File Assets domain; the request stores references and metadata, not file bytes.

## 10. `leave_transactions`

### 10.1 Purpose

Provides an append-only ledger of all leave balance changes.

The transaction collection is the source for explaining how a balance was calculated.

### 10.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Transaction ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `leaveTypeId` | ObjectId | Yes | Leave type |
| `leaveBalanceId` | ObjectId | Yes | Affected balance |
| `leaveRequestId` | ObjectId | No | Related request |
| `type` | String | Yes | Transaction type |
| `quantity` | Number | Yes | Positive magnitude |
| `balanceEffect` | Number | Yes | Signed effect on available or used balance according to transaction type |
| `unit` | String | Yes | `day` or `half_day` |
| `description` | String | Yes | Human-readable explanation |
| `sourceType` | String | Yes | `policy`, `request`, `adjustment`, `carry_forward`, `expiry`, `reversal`, or `system` |
| `sourceId` | ObjectId | No | Related source record |
| `idempotencyKey` | String | Yes | Unique operation key |
| `actorAccountType` | String | Yes | `platform`, `organization`, `employee`, or `system` |
| `actorAccountId` | ObjectId | No | Actor account reference |
| `createdAt` | Date | Yes | Transaction timestamp |

### 10.3 Transaction types

Initial transaction types:

| Type | Purpose |
|---|---|
| `opening_credit` | Initial balance creation |
| `accrual_credit` | Periodic entitlement accrual |
| `manual_credit` | Authorized additional credit |
| `manual_debit` | Authorized balance deduction |
| `carry_forward_credit` | Balance carried into a new period |
| `expiry_debit` | Expiration of unused entitlement |
| `request_reservation` | Reserve balance for a pending request |
| `reservation_release` | Release a pending reservation |
| `leave_debit` | Convert approved leave into consumed balance |
| `leave_reversal` | Reverse previously consumed leave |

### 10.4 Ledger rules

- Transactions are append-only.
- Existing transactions must not be edited or deleted during ordinary operations.
- Corrections must create reversal or adjustment transactions.
- Each business operation must use an idempotency key.
- Duplicate idempotency keys must not apply the same balance change twice.
- A transaction must reference a balance belonging to the same organization, employee, and leave type.
- Request-related transactions must reference a request belonging to the same employee and organization.
- Transaction quantity must be positive; direction is represented by transaction type and balance effect.
- Balance projection updates and transaction insertion must be atomic.
- If the database deployment cannot provide the required transaction guarantees, the implementation must use a documented alternative that prevents partial updates and duplicate consumption.

## 11. `leave_approval_records`

### 11.1 Purpose

Stores the immutable history of leave request decisions and workflow actions.

This collection is separate from the current request status.

### 11.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Approval record ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `leaveRequestId` | ObjectId | Yes | Related leave request |
| `action` | String | Yes | Workflow action |
| `fromStatus` | String | No | Previous request status |
| `toStatus` | String | Yes | New request status |
| `actorAccountType` | String | Yes | `organization`, `employee`, `platform`, or `system` |
| `actorAccountId` | ObjectId | No | Acting account |
| `actorEmployeeProfileId` | ObjectId | No | Employee identity when applicable |
| `note` | String | No | Decision or action note |
| `reasonCode` | String | No | Structured reason |
| `createdAt` | Date | Yes | Action timestamp |

### 11.3 Actions

Initial actions:

- `submitted`
- `approved`
- `rejected`
- `withdrawn`
- `cancelled`
- `reservation_created`
- `reservation_released`
- `correction_recorded`

### 11.4 Rules

- Approval records are append-only.
- A record must reference a request from the same organization.
- The actor must be authenticated and authorized for the action.
- Employee Accounts may withdraw their own eligible pending requests.
- Organization Accounts may approve or reject only when they have the relevant permission.
- A reviewer must not approve a request they submitted on behalf of the employee unless an explicitly approved exception policy exists.
- Self-approval restrictions must be enforced by the backend, not only the frontend.
- Platform access must not imply leave approval permission.
- Every final decision must record the actor, action, timestamp, and resulting status.

## 12. Leave Request Lifecycle

### 12.1 Initial workflow

1. Employee opens the leave request page.
2. System resolves the Employee Profile and organization from authenticated identity.
3. System loads active leave types and applicable policy versions.
4. Employee selects leave type and requested dates.
5. System validates eligibility, notice period, employment dates, overlap, and required documents.
6. System resolves applicable work schedules and holidays.
7. System calculates chargeable leave days.
8. System checks available balance.
9. System creates the request and reserves balance where applicable.
10. System records the submission and reservation history.
11. Authorized HR/Admin reviews the request.
12. If approved, the reservation is converted into consumed leave.
13. If rejected, the reservation is released.
14. Employee receives the decision through the Notifications domain when implemented.

### 12.2 State transitions

```text
draft
  |
  v
pending
  |-------------------|
  v                   v
approved             rejected
  |                   |
  v                   |
cancelled              |
                      |
pending -> withdrawn
```

A cancelled approved request must create the appropriate reversal or adjustment transactions. It must not erase the original approval or debit.

## 13. Balance Management

### 13.1 Balance creation

A balance may be initialized when:

- An employee becomes eligible for a leave policy.
- A new leave period begins.
- A policy is assigned to an employee.
- An authorized migration or adjustment initializes historical entitlement.

The exact employee-policy assignment mechanism must be agreed before implementation. Do not assume every employee automatically receives every leave policy.

### 13.2 Reservation behavior

A pending request must reserve the required balance to prevent multiple concurrent pending requests from consuming the same available entitlement.

On submission:

- Create the pending request.
- Create a reservation transaction.
- Increase `reserved`.
- Decrease `available`.

On approval:

- Release or convert the reservation.
- Increase `used`.
- Decrease `reserved`.
- Preserve the same total entitlement effect.
- Record the leave debit and approval history.

On rejection or eligible withdrawal:

- Decrease `reserved`.
- Increase `available`.
- Record reservation release.

These operations must be atomic and idempotent.

### 13.3 Manual adjustments

Manual adjustments require:

- An authorized actor.
- A reason.
- A positive quantity and explicit credit/debit direction.
- A ledger transaction.
- An audit record.
- Updated balance projection.

No direct editing of the balance total is permitted.

## 14. Scheduling and Holiday Integration

The Leave domain must use the Scheduling domain to determine chargeable leave days.

Required inputs:

- Employee's effective work schedule.
- Effective schedule version for each date.
- Organization timezone.
- Weekly working days.
- Organization holidays.
- Leave policy consumption rules.

The initial proposed calculation excludes weekly days off and full-day organization holidays from chargeable leave, subject to policy approval.

The calculation result must be stored with the request so that later schedule or holiday changes do not silently alter an existing request's recorded duration.

A leave request that spans a schedule change must use the applicable schedule version for each relevant date.

## 15. Attendance Integration

The Leave domain does not create or edit attendance records directly.

Attendance may query approved leave to determine whether an employee is on approved leave for a given date.

The integration must define how approved leave interacts with:

- Automatic absence processing.
- Attendance status.
- Attendance dashboards.
- Employee attendance history.
- Attendance review workflows.

The initial proposed rule is that approved leave prevents an employee from being marked absent for covered dates. This must be confirmed with the Attendance domain before implementation.

Pending or rejected leave must not automatically count as approved leave.

Attendance must not infer approved leave merely from a leave request's date range without verifying its final status and organization/employee references.

## 16. Payroll Integration

The Leave domain owns the leave classification and approval outcome.

Payroll owns payroll calculations.

The Leave domain provides:

- Leave type.
- Paid/unpaid classification.
- Approved dates.
- Chargeable leave duration.
- Relevant policy snapshot.
- Cancellation and reversal history.

Payroll must determine the financial effect according to the applicable payroll rules.

No salary deduction amount should be calculated or stored in the Leave domain.

## 17. Validation Requirements

### 17.1 Request date validation

- `startDate` and `endDate` must be valid calendar dates.
- `startDate` must not be after `endDate`.
- Requests must follow the policy's backdating and notice rules.
- Requested dates must be within the employee's eligible employment period unless a separately approved rule allows otherwise.
- A request must not conflict with another active request for the same employee.
- The service must use the relevant organization-local date and timezone.

### 17.2 Balance validation

- Chargeable duration must be greater than zero for balance-consuming leave.
- The request must not exceed available balance unless the applicable policy permits negative balances.
- Pending reservations must be included in available balance calculations.
- A concurrent request must not reserve the same available balance twice.
- Rejection and withdrawal must release reservations exactly once.

### 17.3 Approval validation

- Only an authorized Organization Account can approve or reject.
- The reviewer must belong to the request's organization.
- The reviewer must have the relevant permission, such as `leave.approve`.
- The request must still be pending at decision time.
- A final decision must be applied only once.
- All actions must be audited.

### 17.4 Reference validation

Every reference must be validated for organization ownership:

- Employee Profile.
- Leave Type.
- Leave Policy.
- Leave Policy Version.
- Leave Balance.
- Leave Request.
- File Asset.

## 18. Index Strategy

### 18.1 `leave_types`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, code: 1 }` | Organization-unique leave type |
| `{ organizationId: 1, status: 1 }` | List active leave types |

### 18.2 `leave_policies`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, leaveTypeId: 1, status: 1 }` | Find policies by leave type |
| `{ organizationId: 1, status: 1 }` | List policies |

### 18.3 `leave_policy_versions`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, leavePolicyId: 1, versionNumber: 1 }` | Unique policy version |
| `{ organizationId: 1, leavePolicyId: 1, effectiveFrom: 1 }` | Resolve policy by date |

Effective-period overlap must be prevented by concurrency-safe service validation.

### 18.4 `leave_balances`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, employeeProfileId: 1, leaveTypeId: 1, periodStart: 1 }` | One balance per employee/type/period |
| `{ organizationId: 1, employeeProfileId: 1, status: 1 }` | Employee balance list |
| `{ organizationId: 1, leaveTypeId: 1, periodStart: 1 }` | Organization leave reporting |

### 18.5 `leave_requests`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, employeeProfileId: 1, startDate: 1, endDate: 1 }` | Employee request history and overlap checks |
| `{ organizationId: 1, status: 1, submittedAt: -1 }` | HR/Admin pending queue |
| `{ organizationId: 1, employeeProfileId: 1, status: 1 }` | Employee request list |
| `{ organizationId: 1, leaveTypeId: 1, status: 1 }` | Leave reporting |

Date overlap validation must be handled by the service; a normal compound index cannot prevent all overlapping date ranges.

### 18.6 `leave_transactions`

| Index | Purpose |
|---|---|
| Unique `{ organizationId: 1, idempotencyKey: 1 }` | Prevent duplicate balance operations |
| `{ organizationId: 1, leaveBalanceId: 1, createdAt: 1 }` | Balance ledger history |
| `{ organizationId: 1, employeeProfileId: 1, createdAt: -1 }` | Employee transaction history |
| `{ organizationId: 1, leaveRequestId: 1 }` | Request-related transactions |

### 18.7 `leave_approval_records`

| Index | Purpose |
|---|---|
| `{ organizationId: 1, leaveRequestId: 1, createdAt: 1 }` | Request approval history |
| `{ organizationId: 1, actorAccountType: 1, actorAccountId: 1, createdAt: -1 }` | Reviewer activity history |

## 19. Permissions

Initial permission identifiers:

| Permission | Purpose |
|---|---|
| `leave.types.view` | View leave types |
| `leave.types.manage` | Create and manage leave types |
| `leave.policies.view` | View leave policies |
| `leave.policies.manage` | Create and manage policies |
| `leave.balances.view` | View employee balances |
| `leave.balances.adjust` | Make authorized balance adjustments |
| `leave.requests.view` | View permitted leave requests |
| `leave.requests.create` | Create a request on behalf of an employee |
| `leave.requests.withdraw` | Withdraw eligible requests |
| `leave.approve` | Approve or reject leave requests |
| `leave.reports.view` | View leave reports |

Employee self-service access is scoped to the Employee Profile linked to the authenticated Employee Account.

The initial role-to-permission matrix must be approved separately. Do not grant all leave permissions automatically to every HR/Admin account.

## 20. Migration and Implementation Requirements

The uploaded source audit did not identify a dedicated Leave module in the existing source archive.

Therefore, this is a new domain rather than a direct rename of existing Leave collections.

Before implementation:

1. Confirm there are no leave-related records stored in unrelated legacy collections or external systems.
2. Confirm the employee lifecycle fields required for leave eligibility.
3. Approve the leave year and entitlement period rules.
4. Approve initial leave types and policy defaults.
5. Approve balance initialization rules.
6. Approve half-day request representation.
7. Approve whether unpaid leave needs a balance.
8. Approve cancellation rules for already approved leave.
9. Approve the relationship between approved leave and Attendance absence processing.
10. Approve the relationship between paid/unpaid leave and Payroll.
11. Create collections and indexes through controlled migrations.
12. Test duplicate submission, concurrent reservation, approval, rejection, withdrawal, cancellation, and retry behavior.
13. Verify organization isolation and employee own-record access.

No existing attendance data should be changed by creating the Leave domain.

## 21. Open Decisions

| ID | Decision | Status |
|---|---|---|
| LEAVE-DEC-001 | Employee submits and HR/Admin approves | Approved workflow direction |
| LEAVE-DEC-002 | Initial leave units are days and half-days | Proposed |
| LEAVE-DEC-003 | Hour-based leave | Deferred |
| LEAVE-DEC-004 | Leave year definition (calendar year, fiscal year, or joining anniversary) | Pending |
| LEAVE-DEC-005 | Initial default leave types and entitlements | Pending |
| LEAVE-DEC-006 | Accrual frequency and proration rules | Pending |
| LEAVE-DEC-007 | Carry-forward and expiry rules | Pending |
| LEAVE-DEC-008 | Weekly days off and holidays excluded from chargeable leave | Proposed |
| LEAVE-DEC-009 | Negative leave balance policy | Per leave type; approval pending |
| LEAVE-DEC-010 | Balance reservation at request submission | Proposed |
| LEAVE-DEC-011 | Cancellation rules for approved leave | Pending |
| LEAVE-DEC-012 | One-step HR/Admin approval in initial version | Proposed |
| LEAVE-DEC-013 | Multi-level approval workflow | Deferred |
| LEAVE-DEC-014 | Self-approval prohibition | Proposed |
| LEAVE-DEC-015 | Approved leave prevents automatic absence marking | Pending Attendance integration approval |
| LEAVE-DEC-016 | Paid/unpaid leave financial impact is calculated by Payroll | Proposed |
| LEAVE-DEC-017 | Employee-policy assignment and eligibility enrollment mechanism | Pending |
| LEAVE-DEC-018 | Historical balance migration | Pending data and policy audit |

## 22. Approval Criteria

This document is ready for approval when:

- Leave types and policy ownership are clear.
- Policy versioning and effective dates are accepted.
- Leave year and entitlement period are defined.
- Balance calculation and reservation rules are accepted.
- Request lifecycle and approval authority are accepted.
- Holiday and weekly-off calculation is agreed with Scheduling.
- Approved leave integration is agreed with Attendance.
- Paid/unpaid classification is agreed with Payroll.
- Indexes and tenant isolation requirements are reviewed.
- Required transaction and concurrency behavior is technically validated.

**Important:** This document defines the proposed target database design. It does not authorize production migrations or application implementation by itself.