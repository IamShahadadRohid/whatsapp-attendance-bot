HR Management Software: Architecture Document
Draft v0.1, December 15, 2026
The system is one multi-tenant HR application with three access levels (Platform, Organization, Employee), isolated by organization. Locations are defined only at the Organization level: one office location and one remote location, and each employee is assigned to one of them.
1. Principles
• One application and one database, with three route groups: /platform, /admin and employee self-service.
• Every tenant record carries organization_id, and every query is scoped by it.
• No public sign-up. Platform creates organizations and their first Org Admin; Org Admins create HR/admin users and employees.
• Permissions are enforced on the server. Hiding a menu item is only a convenience.
• Sensitive changes (salary, attendance overrides, role changes) always write an audit log entry.
2. Access levels
Level
Who
Route prefix
Scope
Platform
Super Admin, Platform Support
/platform
Create and suspend organizations, manage platform users, view platform metrics. No employee data by default.
Organization
Org Admin, HR Manager
/admin
Manage employees, admins/HR, locations, attendance, leave, schedule and payroll for their own organization only.
Employee
Employee
/employee
View and request things about themselves only.
3. Navigation map
Platform
• Dashboard
• Organizations
• Platform Users
• My Account
Organization
• Dashboard
• Management: Employees, Admins/HR, Departments and Designations, Locations
• Attendance and Attendance Reviews
• Leave: requests, types, policies, balances
• Schedule & Holidays
• Payroll: salary structures, payroll runs, payslips
• Documents, Reports, Announcements, Audit Log
• Organization Settings, My Account
Employee
• Dashboard, My Profile, My Attendance, My Leave, My Schedule, My Payroll, My Documents, Notifications, Account Settings
Each employee page mirrors one organization module (My Attendance with Attendance, My Leave with Leave, My Payroll with Payroll), so they share one data model.
4. Location model
Locations are the one area with strict ownership rules.
1.  Only the Organization level creates and edits locations (Org Admin, and HR when granted the permission). Platform users and employees cannot.
2.  Each organization has two locations for now: one Office and one Remote.
3.  The Office location stores name, address, latitude, longitude and an allowed radius in meters.
4.  The Remote location stores its own coordinates and a 20 meter geofence range, managed by the organization.
5.  Each employee has a work location type, office or remote. That value decides which location's coordinates apply to that employee.
Employee work location
Coordinates used
Attendance check
Office
Office latitude, longitude and radius
Check-in inside the radius is accepted; outside it is flagged for Attendance Review.
Remote
Remote location coordinates, as configured
Check-in within 20 meters of the remote coordinates is accepted; outside it is flagged for Attendance Review.
Design note: store locations in one table with a type column and a unique constraint on (organization_id, type). Adding a third location type later then needs no schema change.
Switching between office and remote needs admin approval: the request is submitted, an Org Admin approves or rejects it, and on approval the employee's work location type changes. Every request and decision is written to the audit log.
5. Core data model
Entity
Key fields
Notes
Organization
name, status, plan, settings
Created by Platform only.
User
email, password hash, level, status
Login identity for all three levels.
Role / Permission
role, permission keys
Org Admin, HR Manager, Employee, Platform roles.
Employee
user, organization, department, designation, work location type, join date
One user maps to one employee record.
Location
organization, type (office/remote), coordinates, radius
At most one per type per organization.
Attendance record
employee, date, check-in/out time and coordinates, status
Linked to the employee's work location.
Attendance review
record, reason, reviewer, decision
For flagged or corrected records.
Schedule / Shift
employee, shift, working days
Weekend days are configurable.
Holiday
organization, date, name
Public and company holidays.
Leave type / policy / request
type, days, balance, approver, status
Balances update on approval.
Salary structure / Payroll run / Payslip
components, period, net pay
Depends on attendance and leave.
Document
employee, category, file, visibility
Personal and company documents.
Notification
recipient, type, read state
In-app first, email later.
Audit log
actor, action, target, time
Append-only.
6. Key flows
1.  Organization onboarding: Platform creates the organization and first Org Admin, who defines the office and remote locations, then adds HR users and employees.
2.  Employee check-in: the app reads the employee's work location type, compares the reported coordinates with that location, then records the result as accepted or flagged.
3.  Attendance review: HR opens flagged records, approves or corrects them, and the decision is logged.
4.  Leave request: employee submits, the approver decides, the balance and schedule update.
5.  Payroll run: HR starts a run for a period, the system combines salary structure, attendance and leave, HR reviews, then publishes payslips to My Payroll.
7. Technical architecture (recommendations)
• React for the web frontend and Express.js for the API, both written in TypeScript, with shared types between them.
• Relational database (PostgreSQL suggested) with organization_id on all tenant tables; row-level security is recommended as a second isolation layer.
• Background jobs for payroll runs, notifications and reports.
• Object storage for documents, with access checked per request.
• Append-only audit log.
8. Security
• Role-based access control with permission keys per module (for example attendance.review, payroll.run).
• Strong password policy, session expiry, and optional two-factor authentication for admin and platform users.
• Any Platform impersonation of an organization user is explicit, time-limited and logged.
• Salary, documents and personal data are visible only to roles with the matching permission.
9. Bangladesh considerations
• Weekend days are configurable per organization (commonly Friday and Saturday).
• Holiday calendar is managed per organization, including religious holidays that move each year.
• Currency is BDT; Bangla interface support can be added later.
• Payroll components and tax rules are configuration, not hard-coded, so they can follow rule changes.
10. Delivery phases
1.  Foundation: authentication, roles and permissions, multi-tenancy, Platform Organizations and Users.
2.  Core HR: employees, admins/HR, locations, schedule and holidays.
3.  Time and leave: attendance, attendance reviews, leave.
4.  Payroll: salary structures, runs, payslips.
5.  Extras: documents, reports, announcements, recruitment, performance.
11. Decisions and open questions
• Decided: the remote location uses a 20 meter geofence range.
• Decided: employees can switch between office and remote with admin approval.
• Decided: each organization is one customer of the platform.
• Decided: React, Express.js and TypeScript.
• Decided: the employee level uses the /employee URL prefix.