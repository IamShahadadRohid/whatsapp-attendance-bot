# Payroll Database Schema

**Document:** Payroll Database Schema  
**Version:** 1.0  
**Status:** Draft — Target Database Design  
**Domain:** Payroll  
**Database:** MongoDB / Mongoose  
**Initial currency:** BDT (organization-configurable)  
**Initial scope:** Salary, allowances, deductions, tax, payroll processing, payroll records, and payslips

---

## 1. Purpose

This document defines the target database structure for the Payroll domain of Lead Bangladesh HRMS.

The Payroll domain will support:

- Employee salary structures.
- Basic salary and salary components.
- Fixed and variable allowances.
- Recurring and one-time deductions.
- Employee-specific salary assignments.
- Effective-dated salary changes.
- Payroll periods.
- Payroll runs and calculation workflows.
- Attendance and leave inputs.
- Tax configuration and employee tax information.
- Employee payroll records.
- Payroll adjustments.
- Payslip generation and secure access.
- Payroll finalization and payment tracking.
- Payroll audit history.

Payroll is a separate domain. It consumes information from Employee, Organization, Attendance, Leave, and other domains but does not take ownership of their records.

## 2. Domain Ownership

| Domain | Owns |
|---|---|
| Organization | Organization identity, organization settings, roles, permissions |
| Employee | Employee Profile, employment information, employee bank account details |
| Payroll | Salary components, salary structures, salary assignments, payroll settings, payroll periods, payroll runs, payroll records, payroll line items, payroll adjustments, tax configuration, payslips |
| Attendance | Attendance records and attendance calculations |
| Leave | Leave types, leave requests, leave balances, approved leave |
| Scheduling | Work schedules, schedule assignments, holidays |
| Identity | Authentication accounts and sessions |
| Shared Files | Physical document storage and file asset metadata |

**Important ownership rule:** The Employee domain owns employee identity and employment information. Payroll owns salary and compensation assignments. If the earlier general schema document lists `employee_compensation` as an Employee-owned collection, reconcile that entry to this Payroll ownership model before implementation. Do not create two competing compensation collections.

## 3. Design Principles

1. Every payroll document belongs to exactly one organization.
2. Every employee payroll record references an Employee Profile in that organization.
3. Payroll operations must enforce organization and employee scope on the backend.
4. Salary changes must be effective-dated.
5. Historical salary assignments must remain available for audit.
6. Published salary structures and finalized payroll calculations must not be silently overwritten.
7. Every payroll run must identify its calculation period and input cutoff.
8. Every finalized payroll record must preserve the values used in its calculation.
9. Every earnings and deduction item must be traceable to a component or adjustment.
10. Payroll calculations must use decimal-safe monetary arithmetic.
11. Do not use JavaScript floating-point arithmetic directly for financial calculations.
12. Monetary values must use a consistent precision and rounding policy.
13. Payroll finalization must be idempotent and concurrency-safe.
14. A finalized payroll run must not be recalculated in place.
15. Corrections to finalized payroll must use an authorized adjustment or reversal workflow.
16. Payslips must represent finalized payroll data and must not change when future salary settings change.
17. Tax rates, thresholds, exemptions, and statutory rules must be effective-dated configuration, not hardcoded application constants.
18. Payroll must not duplicate Attendance, Leave, Employee, or Bank Account source records.

## 4. Collection Overview

| Collection | Responsibility |
|---|---|
| `payroll_settings` | Organization payroll configuration |
| `salary_components` | Earnings and deduction component definitions |
| `salary_structures` | Reusable salary package definitions |
| `salary_structure_versions` | Immutable salary structure versions |
| `salary_assignments` | Employee-specific salary assignment history |
| `employee_tax_profiles` | Employee tax-related declarations and configuration |
| `tax_configurations` | Organization tax configuration identity |
| `tax_configuration_versions` | Effective-dated tax rules |
| `payroll_periods` | Payroll calendar and processing period |
| `payroll_runs` | Payroll batch execution and lifecycle |
| `payroll_records` | Employee-level payroll result |
| `payroll_line_items` | Detailed earnings, deductions, and tax lines |
| `payroll_adjustments` | Authorized one-time and correction adjustments |
| `payslips` | Finalized employee payslip metadata and file reference |

## 5. `payroll_settings`

### 5.1 Purpose

Stores organization-wide payroll settings.

### 5.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Settings ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `currency` | String | Yes | ISO currency code; proposed default `BDT` |
| `currencyPrecision` | Number | Yes | Monetary decimal precision |
| `payFrequency` | String | Yes | `monthly` initially |
| `payDay` | Number | No | Preferred payment day |
| `periodStartDay` | Number | Yes | Payroll period start configuration |
| `periodEndDay` | Number | Yes | Payroll period end configuration |
| `timezone` | String | Yes | Organization payroll timezone |
| `workingDaysPerMonth` | Number | No | Optional calculation basis |
| `roundingMode` | String | Yes | Approved monetary rounding mode |
| `negativeNetPayBehavior` | String | Yes | `block`, `carry_forward`, or `review` |
| `defaultTaxConfigurationId` | ObjectId | No | Default tax configuration |
| `defaultPayrollAccountReference` | String | No | Optional accounting integration reference |
| `status` | String | Yes | `active` or `inactive` |
| `createdBy` | ObjectId | Yes | Creating account |
| `updatedBy` | ObjectId | No | Updating account |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 5.3 Rules

- One active payroll settings document per organization.
- Currency must be a valid supported currency code.
- Initial product default is BDT, but it must remain configurable.
- Payroll period boundaries must be explicit.
- Timezone must be an IANA timezone identifier.
- Rounding behavior must be consistent across payroll calculations.
- Changing settings must not alter finalized payroll.
- Settings changes that affect calculations must be recorded in audit history.

## 6. `salary_components`

### 6.1 Purpose

Defines reusable earnings and deduction components.

Examples:

**Earnings**
- Basic Salary.
- House Rent Allowance.
- Medical Allowance.
- Transport Allowance.
- Food Allowance.
- Festival Bonus.
- Overtime.
- Other Earnings.

**Deductions**
- Tax.
- Loan Repayment.
- Advance Recovery.
- Unpaid Leave Deduction.
- Other Deductions.

These are examples. The organization controls which components are created and enabled.

### 6.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Component ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Component display name |
| `code` | String | Yes | Organization-unique component code |
| `category` | String | Yes | `earning`, `deduction`, or `employer_contribution` |
| `calculationType` | String | Yes | `fixed`, `percentage`, or `manual` |
| `defaultAmount` | Decimal | No | Default fixed amount |
| `percentageOf` | String | No | Supported calculation base |
| `percentageRate` | Decimal | No | Percentage rate |
| `taxable` | Boolean | Yes | Whether component is treated as taxable under the applicable tax rules |
| `recurring` | Boolean | Yes | Whether it normally repeats |
| `includeInGrossPay` | Boolean | Yes | Whether it contributes to gross earnings |
| `includeInNetPay` | Boolean | Yes | Whether it affects net pay |
| `displayOrder` | Number | Yes | Payslip display order |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `createdBy` | ObjectId | Yes | Creating account |
| `updatedBy` | ObjectId | No | Updating account |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 6.3 Calculation rules

Supported initial percentage bases should be an explicit allowlist, such as:

- `basic_salary`
- `gross_earnings`
- `fixed_earnings`

Do not execute arbitrary formulas or user-supplied code from database records.

If a calculation requires more complex logic, implement it as a reviewed, versioned calculation rule in application code.

### 6.4 Rules

- Component code is unique within an organization.
- Component category determines whether it is an earning, deduction, or employer contribution.
- Employer contributions must not be included in employee net pay unless a separately defined rule explicitly requires it.
- Taxability is evaluated using the applicable tax configuration; the component's flag is not a substitute for tax-law calculations.
- An inactive component cannot be added to a new salary structure version.
- Existing finalized payroll lines preserve their historical component name, code, category, and calculation details.
- Components already used in finalized payroll must not be physically deleted.

## 7. `salary_structures`

### 7.1 Purpose

Stores reusable salary package identities.

A salary structure defines a named package that can be assigned to one or more employees.

### 7.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Structure ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Structure name |
| `code` | String | Yes | Organization-unique code |
| `description` | String | No | Description |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `currentVersionId` | ObjectId | No | Current published version |
| `createdBy` | ObjectId | Yes | Creating account |
| `updatedBy` | ObjectId | No | Updating account |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 7.3 Rules

- Structure code must be unique within an organization.
- A structure may have multiple immutable versions.
- A salary structure identity does not contain the authoritative employee salary.
- Employee salary is determined by the effective salary assignment and its referenced structure version.
- Inactive structures cannot be assigned to new employees.

## 8. `salary_structure_versions`

### 8.1 Purpose

Stores immutable salary component definitions for each structure version.

### 8.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Structure version ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `salaryStructureId` | ObjectId | Yes | Parent structure |
| `versionNumber` | Number | Yes | Sequential version |
| `effectiveFrom` | String | Yes | Inclusive local date |
| `effectiveTo` | String | No | Exclusive local date |
| `components` | Array | Yes | Salary component definitions |
| `basicSalary` | Decimal | Yes | Basic salary amount |
| `grossSalary` | Decimal | Yes | Expected gross fixed salary |
| `currency` | String | Yes | Currency code |
| `changeReason` | String | No | Reason for change |
| `publishedBy` | ObjectId | Yes | Publishing account |
| `publishedAt` | Date | Yes | Publication timestamp |
| `createdAt` | Date | Yes | Creation timestamp |

### 8.3 Component entry

Each `components` item is an embedded snapshot:

| Field | Type | Required | Description |
|---|---|---:|---|
| `salaryComponentId` | ObjectId | Yes | Component reference |
| `nameSnapshot` | String | Yes | Component name at publication |
| `codeSnapshot` | String | Yes | Component code at publication |
| `category` | String | Yes | Earning, deduction, or employer contribution |
| `calculationType` | String | Yes | Fixed, percentage, or manual |
| `amount` | Decimal | No | Fixed amount |
| `percentageRate` | Decimal | No | Percentage rate |
| `percentageOf` | String | No | Calculation base |
| `taxable` | Boolean | Yes | Tax classification input |
| `recurring` | Boolean | Yes | Recurring component |
| `displayOrder` | Number | Yes | Display order |

### 8.4 Rules

- Published structure versions are immutable.
- Structure versions must not overlap for the same structure.
- Component references must belong to the same organization.
- The sum of configured fixed earnings must reconcile to the published gross salary according to the approved calculation rules.
- Percentage-based components must use an allowlisted calculation base.
- A salary structure version must be retained when referenced by an employee assignment or payroll record.
- A change to a salary structure creates a new version.

## 9. `salary_assignments`

### 9.1 Purpose

Connects an Employee Profile to an effective salary structure version and records employee-specific salary terms.

This is the authoritative record of an employee's assigned salary package.

### 9.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Assignment ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `salaryStructureId` | ObjectId | Yes | Salary structure |
| `salaryStructureVersionId` | ObjectId | Yes | Applied version |
| `effectiveFrom` | String | Yes | Inclusive effective date |
| `effectiveTo` | String | No | Exclusive end date |
| `basicSalaryOverride` | Decimal | No | Employee-specific basic salary override |
| `componentOverrides` | Array | No | Approved employee-specific component overrides |
| `currency` | String | Yes | Currency |
| `employmentTypeSnapshot` | String | No | Employment type at assignment |
| `status` | String | Yes | `active`, `scheduled`, `ended`, or `cancelled` |
| `changeReason` | String | Yes | Reason for assignment |
| `approvedBy` | ObjectId | Yes | Authorizing account |
| `approvedAt` | Date | Yes | Approval timestamp |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 9.3 Rules

- Employee and salary structure must belong to the same organization.
- The referenced structure version must belong to the referenced structure.
- Salary assignment must have an effective date.
- An employee must not have conflicting active salary assignments for the same date.
- Salary changes create new assignment history; they must not overwrite previous effective periods.
- Overrides must be explicitly authorized and auditable.
- An employee's finalized payroll record retains the exact salary values used even if the assignment changes later.
- Salary assignment is separate from Employee Account login and Organization Account access.

## 10. `employee_tax_profiles`

### 10.1 Purpose

Stores employee-specific tax information required by payroll.

This collection stores employee declarations and configuration references, not the final calculated tax liability.

### 10.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Tax profile ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `taxConfigurationId` | ObjectId | No | Applicable tax configuration |
| `taxpayerReference` | String | No | Protected taxpayer reference |
| `taxpayerCategory` | String | No | Applicable category |
| `residencyStatus` | String | No | Applicable residency classification |
| `declarations` | Object | No | Employee tax declarations |
| `effectiveFrom` | String | Yes | Inclusive effective date |
| `effectiveTo` | String | No | Exclusive end date |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `verifiedBy` | ObjectId | No | Verifying account |
| `verifiedAt` | Date | No | Verification timestamp |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 10.3 Rules

- Taxpayer identifiers are sensitive data and require restricted access.
- Do not expose tax profile fields through ordinary employee profile APIs.
- Do not log taxpayer identifiers or full declarations.
- Tax profile access must be permission-controlled and audited.
- Historical payroll must retain a tax calculation snapshot rather than relying on the current tax profile.

## 11. `tax_configurations`

### 11.1 Purpose

Stores the identity of an organization's tax configuration.

### 11.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Tax configuration ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Configuration name |
| `jurisdiction` | String | Yes | Applicable jurisdiction |
| `taxYearCode` | String | Yes | Tax year identifier |
| `status` | String | Yes | `active`, `inactive`, or `archived` |
| `currentVersionId` | ObjectId | No | Current version |
| `createdBy` | ObjectId | Yes | Creating account |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 11.3 Rules

- Tax configuration must be organization-scoped.
- Jurisdiction and tax year must be explicit.
- A configuration may have multiple immutable versions.
- A tax configuration must not be assumed to be identical for every employee.
- A configuration must not be published as legally valid until reviewed against applicable law and approved by the organization.

## 12. `tax_configuration_versions`

### 12.1 Purpose

Stores effective-dated tax rules used by payroll calculations.

### 12.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Tax version ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `taxConfigurationId` | ObjectId | Yes | Parent configuration |
| `versionNumber` | Number | Yes | Sequential version |
| `effectiveFrom` | String | Yes | Inclusive effective date |
| `effectiveTo` | String | No | Exclusive end date |
| `taxYearCode` | String | Yes | Tax year |
| `currency` | String | Yes | Currency |
| `calculationMethod` | String | Yes | Reviewed calculation method identifier |
| `taxBrackets` | Array | No | Effective tax brackets |
| `exemptions` | Array | No | Exemption configuration |
| `rebates` | Array | No | Rebate configuration |
| `withholdingRules` | Object | No | Payroll withholding configuration |
| `roundingRules` | Object | Yes | Tax rounding configuration |
| `sourceReference` | String | No | Official source/reference identifier |
| `reviewedBy` | ObjectId | No | Reviewer |
| `reviewedAt` | Date | No | Review timestamp |
| `publishedBy` | ObjectId | Yes | Publishing account |
| `publishedAt` | Date | Yes | Publication timestamp |
| `createdAt` | Date | Yes | Creation timestamp |

### 12.3 Rules

- Tax versions are immutable after publication.
- Effective periods must not overlap for the same configuration.
- Tax calculations must use a reviewed version effective for the applicable payroll/tax period.
- Tax rules must not be hardcoded into individual salary components.
- The calculation method must be an allowlisted application implementation.
- Arbitrary formulas or executable code stored in MongoDB must not be evaluated.
- Finalized payroll records must preserve the tax configuration version and calculation result.
- Statutory rates, exemptions, thresholds, and filing rules require verification against current applicable law before activation.

## 13. `payroll_periods`

### 13.1 Purpose

Defines the payroll calendar periods for an organization.

### 13.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Period ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `name` | String | Yes | Period display name |
| `periodCode` | String | Yes | Organization-unique period code |
| `periodStart` | String | Yes | Inclusive period start |
| `periodEnd` | String | Yes | Inclusive period end |
| `attendanceCutoffAt` | Date | No | Attendance input cutoff |
| `leaveCutoffAt` | Date | No | Leave input cutoff |
| `adjustmentCutoffAt` | Date | No | Adjustment cutoff |
| `scheduledPayDate` | String | No | Planned payment date |
| `status` | String | Yes | `draft`, `open`, `processing`, `closed`, or `cancelled` |
| `createdBy` | ObjectId | Yes | Creating account |
| `closedBy` | ObjectId | No | Closing account |
| `closedAt` | Date | No | Closure timestamp |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 13.3 Rules

- Period dates must be valid organization-local dates.
- Period start must not be after period end.
- Payroll periods for the same frequency must not overlap.
- A closed period cannot accept ordinary payroll processing.
- Reopening a closed period requires explicit permission, reason, and audit history.
- A period must not be deleted after a payroll run has been finalized.
- Attendance and leave cutoff timestamps must be explicit when those inputs are used.

## 14. `payroll_runs`

### 14.1 Purpose

Represents a payroll processing batch for one organization and payroll period.

### 14.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Payroll run ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `payrollPeriodId` | ObjectId | Yes | Payroll period |
| `runNumber` | Number | Yes | Sequential run number within period |
| `runType` | String | Yes | `regular`, `supplementary`, or `adjustment` |
| `status` | String | Yes | Run lifecycle status |
| `calculationVersion` | String | Yes | Payroll calculation engine version |
| `settingsSnapshot` | Object | Yes | Payroll settings used |
| `inputCutoffSnapshot` | Object | Yes | Attendance and leave cutoffs |
| `taxConfigurationVersionIds` | ObjectId[] | No | Tax versions used |
| `employeeCount` | Number | Yes | Number of included employees |
| `totalGrossEarnings` | Decimal | Yes | Aggregate gross earnings |
| `totalDeductions` | Decimal | Yes | Aggregate deductions |
| `totalTax` | Decimal | Yes | Aggregate tax |
| `totalNetPay` | Decimal | Yes | Aggregate net pay |
| `currency` | String | Yes | Payroll currency |
| `startedAt` | Date | No | Processing start |
| `calculatedAt` | Date | No | Calculation completion |
| `reviewedAt` | Date | No | Review completion |
| `finalizedAt` | Date | No | Finalization timestamp |
| `paidAt` | Date | No | Payment completion timestamp |
| `createdBy` | ObjectId | Yes | Initiating account |
| `reviewedBy` | ObjectId | No | Reviewing account |
| `finalizedBy` | ObjectId | No | Finalizing account |
| `paymentReference` | String | No | Payment batch/reference |
| `failureSummary` | Object | No | Safe processing error summary |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 14.3 Run status

Initial statuses:

- `draft`
- `calculating`
- `calculated`
- `under_review`
- `approved`
- `finalized`
- `partially_paid`
- `paid`
- `failed`
- `cancelled`

### 14.4 Rules

- A payroll run belongs to exactly one organization and period.
- A run must use a single payroll currency.
- A run must record its calculation engine version.
- A run must record its payroll settings and input cutoff snapshots.
- A run cannot be finalized while calculation errors or blocking validation issues remain.
- Only authorized accounts may approve or finalize a run.
- Finalization must be idempotent.
- A finalized run cannot be recalculated in place.
- Corrections after finalization require a supplementary or adjustment run.
- A retry must not duplicate payroll records or payments.
- Aggregate totals must reconcile with employee payroll records.
- Payroll processing must not expose salary information to unauthorized Platform or Organization users.

## 15. `payroll_records`

### 15.1 Purpose

Stores the calculated payroll result for one employee in one payroll run.

This is the employee-level financial result.

### 15.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Payroll record ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `payrollRunId` | ObjectId | Yes | Payroll run |
| `payrollPeriodId` | ObjectId | Yes | Payroll period |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `salaryAssignmentId` | ObjectId | Yes | Applied salary assignment |
| `salaryStructureVersionId` | ObjectId | Yes | Applied salary structure version |
| `taxConfigurationVersionId` | ObjectId | No | Applied tax version |
| `employeeSnapshot` | Object | Yes | Employee identification snapshot |
| `salarySnapshot` | Object | Yes | Salary input snapshot |
| `attendanceSnapshot` | Object | No | Attendance calculation inputs |
| `leaveSnapshot` | Object | No | Approved leave inputs |
| `taxSnapshot` | Object | No | Tax calculation inputs |
| `grossEarnings` | Decimal | Yes | Total earnings |
| `totalDeductions` | Decimal | Yes | Non-tax deductions |
| `taxAmount` | Decimal | Yes | Tax withheld |
| `employerContributions` | Decimal | Yes | Employer-side contributions |
| `netPay` | Decimal | Yes | Employee net pay |
| `currency` | String | Yes | Currency |
| `paymentStatus` | String | Yes | `unpaid`, `processing`, `paid`, or `failed` |
| `paidAmount` | Decimal | Yes | Amount paid |
| `paymentDate` | String | No | Payment date |
| `paymentMethod` | String | No | Payment method |
| `paymentReference` | String | No | Payment reference |
| `calculationStatus` | String | Yes | `calculated`, `review_required`, or `finalized` |
| `calculationWarnings` | Array | No | Non-blocking calculation warnings |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 15.3 Employee snapshot

The snapshot should preserve only information needed to identify and explain the payroll result, such as:

- Employee code.
- Employee name.
- Department name.
- Designation name.
- Employment type.
- Relevant payroll classification.

Do not use the snapshot as the employee's current master record.

### 15.4 Salary snapshot

The salary snapshot should preserve:

- Basic salary.
- Salary structure ID and version.
- Salary assignment ID.
- Component definitions and values.
- Currency.
- Effective salary date.
- Any approved employee-specific overrides.

### 15.5 Attendance snapshot

When attendance affects payroll, preserve the inputs used, such as:

- Payable working days.
- Present days.
- Approved paid leave days.
- Unpaid leave days.
- Unpaid absence days.
- Overtime inputs, if enabled.
- Attendance cutoff.
- Source references or calculation evidence.

The snapshot must not replace the Attendance source records.

### 15.6 Leave snapshot

When leave affects payroll, preserve:

- Approved leave days.
- Paid leave days.
- Unpaid leave days.
- Relevant leave request references.
- Leave calculation cutoff.
- Applied payroll treatment.

The snapshot must not replace Leave source records.

### 15.7 Rules

- One payroll record per employee per payroll run.
- Employee and payroll run must belong to the same organization.
- The salary assignment must be valid for the payroll calculation date or period according to approved rules.
- Finalized payroll values must be immutable.
- Any post-finalization correction must be represented by a separate payroll adjustment or run.
- Net pay must reconcile with earnings, deductions, and tax according to the calculation rules.
- Employer contributions must not be deducted from employee net pay unless a specific legally reviewed rule defines otherwise.
- Payment status is distinct from payroll calculation/finalization status.

## 16. `payroll_line_items`

### 16.1 Purpose

Stores the detailed earnings, deductions, taxes, and employer contributions for each employee payroll record.

### 16.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Line item ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `payrollRunId` | ObjectId | Yes | Payroll run |
| `payrollRecordId` | ObjectId | Yes | Employee payroll record |
| `salaryComponentId` | ObjectId | No | Source salary component |
| `componentCodeSnapshot` | String | Yes | Historical component code |
| `componentNameSnapshot` | String | Yes | Historical component name |
| `category` | String | Yes | `earning`, `deduction`, `tax`, or `employer_contribution` |
| `calculationType` | String | Yes | `fixed`, `percentage`, `manual`, or `system_calculated` |
| `quantity` | Decimal | No | Optional calculation quantity |
| `rate` | Decimal | No | Optional calculation rate |
| `baseAmount` | Decimal | No | Calculation base |
| `amount` | Decimal | Yes | Final line amount |
| `currency` | String | Yes | Currency |
| `taxableAmount` | Decimal | No | Taxable portion |
| `sourceType` | String | Yes | `salary_structure`, `attendance`, `leave`, `tax`, `adjustment`, or `manual` |
| `sourceId` | ObjectId | No | Source record reference |
| `calculationDetails` | Object | No | Safe calculation explanation |
| `displayOrder` | Number | Yes | Payslip ordering |
| `createdAt` | Date | Yes | Creation timestamp |

### 16.3 Rules

- Each line item must belong to the same organization as its payroll record and run.
- Line items are created during payroll calculation.
- Finalized line items are immutable.
- Component name and code snapshots must remain available even if the component is renamed or archived.
- Sensitive tax and salary details must be protected by payroll permissions.
- Line item totals must reconcile to the payroll record totals.
- Calculation details must not contain secrets or unnecessary sensitive personal data.

## 17. `payroll_adjustments`

### 17.1 Purpose

Stores authorized payroll changes that are not ordinary recurring salary structure entries.

Examples:

- One-time bonus.
- One-time allowance.
- Approved recovery.
- Prior-period correction.
- Reimbursement.
- Authorized additional earning.
- Authorized deduction correction.

### 17.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Adjustment ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `payrollPeriodId` | ObjectId | Yes | Intended payroll period |
| `payrollRecordId` | ObjectId | No | Applied payroll record |
| `type` | String | Yes | `earning`, `deduction`, or `employer_contribution` |
| `code` | String | Yes | Adjustment code |
| `description` | String | Yes | Explanation |
| `amount` | Decimal | Yes | Positive adjustment magnitude |
| `currency` | String | Yes | Currency |
| `taxable` | Boolean | Yes | Tax classification input |
| `sourceType` | String | Yes | `manual`, `correction`, `reimbursement`, or `system` |
| `sourceReference` | String | No | External/source reference |
| `status` | String | Yes | `draft`, `pending_approval`, `approved`, `applied`, `rejected`, or `cancelled` |
| `requestedBy` | ObjectId | Yes | Requesting account |
| `approvedBy` | ObjectId | No | Approving account |
| `approvedAt` | Date | No | Approval timestamp |
| `appliedAt` | Date | No | Application timestamp |
| `reason` | String | Yes | Adjustment reason |
| `idempotencyKey` | String | Yes | Duplicate prevention |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 17.3 Rules

- Adjustments must be organization-scoped.
- Employee and payroll period must belong to the same organization.
- Adjustments require a reason.
- Approval must be permission-controlled.
- An adjustment must be applied at most once.
- An applied adjustment cannot be edited in place.
- Corrections to an applied adjustment must use a reversal or a new adjustment.
- Adjustment approval must be auditable.
- A payroll run must record the adjustments included in its calculation.

## 18. `payslips`

### 18.1 Purpose

Stores payslip metadata and the reference to its generated document.

The actual PDF or document bytes belong in the shared File Assets storage system.

### 18.2 Fields

| Field | Type | Required | Description |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Payslip ID |
| `organizationId` | ObjectId | Yes | Owning organization |
| `payrollRunId` | ObjectId | Yes | Finalized payroll run |
| `payrollRecordId` | ObjectId | Yes | Employee payroll record |
| `employeeProfileId` | ObjectId | Yes | Employee |
| `fileAssetId` | ObjectId | Yes | Generated document reference |
| `payslipNumber` | String | Yes | Organization-unique payslip number |
| `periodLabel` | String | Yes | Display period |
| `currency` | String | Yes | Currency |
| `grossEarnings` | Decimal | Yes | Payslip gross earnings |
| `totalDeductions` | Decimal | Yes | Payslip deductions |
| `taxAmount` | Decimal | Yes | Tax withheld |
| `netPay` | Decimal | Yes | Net pay |
| `generatedAt` | Date | Yes | Generation timestamp |
| `publishedAt` | Date | No | Employee availability timestamp |
| `status` | String | Yes | `generated`, `published`, `superseded`, or `voided` |
| `createdAt` | Date | Yes | Creation timestamp |
| `updatedAt` | Date | Yes | Update timestamp |

### 18.3 Rules

- A payslip can be generated only from an approved/finalized payroll record.
- A payslip must belong to the same organization and employee as its payroll record.
- Employee self-service can access only payslips belonging to the authenticated Employee Profile.
- HR/Admin access requires explicit payroll permissions.
- A payslip document must be stored privately.
- Do not expose public or permanent file URLs for payslips.
- File access must be authorized on every request or use a short-lived secure download mechanism.
- A regenerated payslip must retain a traceable relationship to the original.
- A finalized payroll result must not be altered by regenerating its document.

## 19. Payroll Calculation Workflow

### 19.1 Initial workflow

1. Authorized Organization Account opens a payroll period.
2. System identifies eligible employees.
3. System resolves each employee's effective salary assignment.
4. System loads the applicable salary structure version.
5. System resolves approved adjustments for the period.
6. System loads Attendance inputs up to the attendance cutoff.
7. System loads approved Leave inputs up to the leave cutoff.
8. System resolves applicable tax configuration and employee tax profile.
9. Payroll calculation engine calculates earnings.
10. Payroll calculation engine calculates deductions.
11. Payroll calculation engine calculates tax and employer contributions.
12. System calculates net pay.
13. System creates payroll records and line items.
14. Authorized reviewer checks payroll totals and warnings.
15. Authorized account approves the payroll run.
16. Authorized account finalizes the run.
17. System generates payslips.
18. Payslips are published to eligible Employee Accounts.
19. Payment is recorded and reconciled.

### 19.2 Run lifecycle

```text
draft
  |
  v
calculating
  |
  v
calculated
  |
  v
under_review
  |
  v
approved
  |
  v
finalized
  |
  +------> partially_paid
  |
  +------> paid
```

A failed or cancelled run must preserve its audit history. A finalized run must not return to a mutable calculation state.

## 20. Financial Calculation Rules

### 20.1 General calculation model

Conceptually:

```text
Gross Earnings =
    Basic Salary
  + Fixed Allowances
  + Variable Earnings
  + Approved Additional Earnings

Total Deductions =
    Recurring Deductions
  + Approved One-Time Deductions
  + Applicable Unpaid Leave / Absence Deductions
  + Other Authorized Deductions

Net Pay =
    Gross Earnings
  - Total Deductions
  - Employee Tax Withholding
```

Employer contributions are calculated and reported separately unless an applicable rule explicitly requires another treatment.

### 20.2 Monetary precision

- Use MongoDB Decimal128 or a documented integer-minor-unit representation.
- Never use binary floating-point as the authoritative monetary representation.
- Define one rounding policy for each calculation stage.
- Store the final rounded line amount.
- Store enough calculation details to reproduce the amount.
- Reconcile line items with employee totals and run totals.

### 20.3 Salary proration

Salary proration rules must be explicitly configured and versioned.

Possible bases include:

- Calendar days in the payroll period.
- Scheduled working days in the payroll period.
- A fixed organization-defined monthly divisor.

Do not silently mix calculation bases across employees or payroll runs.

### 20.4 Attendance and leave deductions

- Payroll consumes approved Attendance and Leave inputs.
- Payroll must not directly modify attendance records or leave balances.
- Unapproved leave must not automatically become an unpaid deduction.
- An absence deduction must follow an explicitly approved payroll policy.
- Any deduction must retain the source and calculation evidence.
- The applicable schedule and policy inputs must be preserved in the payroll record snapshot.

### 20.5 Tax calculation

- Tax calculation uses the selected tax configuration version.
- Employee tax profile data must be protected.
- Exemptions and rebates must be represented by reviewed configuration.
- The system must not assume a tax threshold or rate without a verified effective-dated rule.
- Tax calculation version and inputs must be preserved with the payroll record.
- Tax configuration changes must not rewrite finalized payroll.

## 21. Permissions

Initial permission identifiers:

| Permission | Purpose |
|---|---|
| `payroll.settings.view` | View payroll settings |
| `payroll.settings.manage` | Manage payroll settings |
| `payroll.components.view` | View salary components |
| `payroll.components.manage` | Manage salary components |
| `payroll.structures.view` | View salary structures |
| `payroll.structures.manage` | Manage salary structures |
| `payroll.salaries.view` | View employee salary assignments |
| `payroll.salaries.manage` | Create and update salary assignments |
| `payroll.tax.view` | View tax configuration |
| `payroll.tax.manage` | Manage tax configuration |
| `payroll.periods.view` | View payroll periods |
| `payroll.periods.manage` | Manage payroll periods |
| `payroll.runs.view` | View payroll runs |
| `payroll.runs.process` | Calculate payroll |
| `payroll.runs.review` | Review payroll |
| `payroll.runs.approve` | Approve payroll |
| `payroll.runs.finalize` | Finalize payroll |
| `payroll.adjustments.view` | View adjustments |
| `payroll.adjustments.manage` | Create and manage adjustments |
| `payroll.adjustments.approve` | Approve adjustments |
| `payroll.payslips.view` | View permitted payslips |
| `payroll.reports.view` | View payroll reports |
| `payroll.payments.manage` | Record and reconcile payments |

Employee self-service access is restricted to the authenticated employee's own published payslips and permitted payroll information.

Do not assume that every `owner`, `admin`, or `hr` account automatically receives every payroll permission. The initial role-to-permission matrix must be approved separately.

## 22. Index Strategy

### `payroll_settings`

- Unique `{ organizationId: 1 }`.

### `salary_components`

- Unique `{ organizationId: 1, code: 1 }`.
- `{ organizationId: 1, category: 1, status: 1 }`.

### `salary_structures`

- Unique `{ organizationId: 1, code: 1 }`.
- `{ organizationId: 1, status: 1 }`.

### `salary_structure_versions`

- Unique `{ organizationId: 1, salaryStructureId: 1, versionNumber: 1 }`.
- `{ organizationId: 1, salaryStructureId: 1, effectiveFrom: 1 }`.

### `salary_assignments`

- `{ organizationId: 1, employeeProfileId: 1, effectiveFrom: 1 }`.
- `{ organizationId: 1, salaryStructureId: 1, status: 1 }`.
- Enforce effective-period overlap rules in the service layer with concurrency protection.

### `employee_tax_profiles`

- `{ organizationId: 1, employeeProfileId: 1, effectiveFrom: 1 }`.
- Protect taxpayer identifiers; do not create unnecessary searchable indexes on sensitive values.

### `tax_configurations`

- `{ organizationId: 1, jurisdiction: 1, taxYearCode: 1, status: 1 }`.

### `tax_configuration_versions`

- Unique `{ organizationId: 1, taxConfigurationId: 1, versionNumber: 1 }`.
- `{ organizationId: 1, taxConfigurationId: 1, effectiveFrom: 1 }`.

### `payroll_periods`

- Unique `{ organizationId: 1, periodCode: 1 }`.
- `{ organizationId: 1, periodStart: 1, periodEnd: 1 }`.

### `payroll_runs`

- Unique `{ organizationId: 1, payrollPeriodId: 1, runNumber: 1 }`.
- `{ organizationId: 1, status: 1, createdAt: -1 }`.

### `payroll_records`

- Unique `{ organizationId: 1, payrollRunId: 1, employeeProfileId: 1 }`.
- `{ organizationId: 1, employeeProfileId: 1, payrollPeriodId: 1 }`.
- `{ organizationId: 1, paymentStatus: 1, payrollPeriodId: 1 }`.

### `payroll_line_items`

- `{ organizationId: 1, payrollRecordId: 1, displayOrder: 1 }`.
- `{ organizationId: 1, payrollRunId: 1, category: 1 }`.

### `payroll_adjustments`

- Unique `{ organizationId: 1, idempotencyKey: 1 }`.
- `{ organizationId: 1, employeeProfileId: 1, payrollPeriodId: 1, status: 1 }`.

### `payslips`

- Unique `{ organizationId: 1, payslipNumber: 1 }`.
- Unique `{ organizationId: 1, payrollRecordId: 1 }` for the active canonical payslip, subject to the approved regeneration/versioning strategy.
- `{ organizationId: 1, employeeProfileId: 1, generatedAt: -1 }`.

## 23. Audit and Security Requirements

Payroll data is highly sensitive.

- Restrict salary, tax, bank, and payslip access by explicit permission.
- Employee Accounts can access only their own permitted payroll data.
- Platform access must not automatically expose organization salary data.
- Any exceptional support access must follow the approved platform support-access workflow and be audited.
- Record salary assignment creation and changes.
- Record salary structure publication.
- Record tax configuration publication.
- Record payroll calculation, review, approval, and finalization.
- Record adjustment creation, approval, and application.
- Record payment status changes.
- Do not log full salary records, taxpayer identifiers, bank account details, or payslip contents.
- Do not store bank account details in payroll records; use the Employee domain's protected bank account reference.
- Secure payslip files and download operations.
- Keep finalized payroll and payslip history according to the approved retention policy.

## 24. Migration and Implementation Requirements

The previous static source audit did not identify a dedicated Payroll module in the uploaded source archive. Payroll is therefore a new target domain based on the current project direction, not a direct rename of existing payroll collections.

Before implementation:

1. Confirm whether any salary information exists in current Employee or Organization records.
2. Inspect existing employee fields and any external payroll spreadsheets or systems.
3. Identify duplicate or conflicting compensation fields.
4. Decide the authoritative salary assignment model.
5. Approve the payroll period and salary proration rules.
6. Approve the initial salary component catalogue.
7. Approve tax configuration ownership and review workflow.
8. Confirm Employee bank account data ownership and access.
9. Approve attendance and leave cutoff behavior.
10. Approve calculation precision and rounding.
11. Approve payroll review, approval, and finalization permissions.
12. Implement schema and indexes through controlled migrations.
13. Test calculation reproducibility, concurrency, idempotency, and rollback.
14. Test employee self-service and organization permission isolation.
15. Validate that finalized historical payroll cannot be changed by later configuration updates.

No existing attendance or employee production records should be overwritten as part of introducing Payroll.

## 25. Open Decisions

| ID | Decision | Status |
|---|---|---|
| PAY-DEC-001 | Payroll supports salary, allowances, deductions, tax, and payslips | Approved scope |
| PAY-DEC-002 | BDT as initial default currency | Proposed |
| PAY-DEC-003 | Monthly payroll as initial frequency | Proposed |
| PAY-DEC-004 | Salary structures with immutable versions | Proposed |
| PAY-DEC-005 | Employee-specific effective-dated salary assignments | Proposed |
| PAY-DEC-006 | Salary proration calculation basis | Pending |
| PAY-DEC-007 | Initial salary component catalogue | Pending |
| PAY-DEC-008 | Payroll period start/end rules | Pending |
| PAY-DEC-009 | Attendance cutoff and unpaid absence treatment | Pending |
| PAY-DEC-010 | Approved leave and unpaid leave treatment | Pending Leave integration |
| PAY-DEC-011 | Tax jurisdiction, tax year, and verified rules | Pending legal/configuration review |
| PAY-DEC-012 | Employee tax declaration requirements | Pending |
| PAY-DEC-013 | Monetary precision and rounding mode | Pending |
| PAY-DEC-014 | Payroll reviewer and approver separation | Pending |
| PAY-DEC-015 | Payroll finalization and reopening policy | Pending |
| PAY-DEC-016 | Payment method and payment reconciliation | Pending |
| PAY-DEC-017 | Payslip regeneration and versioning | Pending |
| PAY-DEC-018 | Bank account ownership in Employee domain | Proposed |
| PAY-DEC-019 | Payroll retention period | Pending |
| PAY-DEC-020 | Supplementary payroll and correction workflow | Proposed |

## 26. Approval Criteria

This document is ready for approval when:

- Payroll collection ownership is confirmed.
- Salary structure and assignment relationships are accepted.
- Effective-dated salary changes are accepted.
- Payroll period and proration rules are defined.
- Salary component categories and calculation types are accepted.
- Attendance and Leave integrations are agreed.
- Tax configuration and legal review responsibilities are defined.
- Financial precision and rounding rules are approved.
- Payroll run lifecycle and approval permissions are accepted.
- Finalization and correction workflows are accepted.
- Payslip security and employee access are accepted.
- Indexes, tenant isolation, and audit requirements are reviewed.

**Important:** This is the proposed target database design. It does not authorize production migration, tax-rule activation, or payroll implementation by itself.