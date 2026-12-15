# Authentication Architecture

**Status:** Draft — recommended authentication rules defined; implementation details pending  
**Version:** 1.1  
**Document:** Identity and Access — Authentication Architecture

## 1. Purpose

This document defines how users authenticate with Lead Bangladesh Workforce SaaS.

It establishes the rules for:

- Login identifiers.
- Password security.
- Access tokens and refresh tokens.
- Session management.
- Account activation.
- Contact verification.
- Password reset and recovery.
- Login protection.
- Logout.
- Account status and authentication restrictions.

Authentication confirms the identity of an account. It does not independently grant permission to access organization or platform resources.

Authorization is handled separately by the Authorization Architecture.

## 2. Authentication Scope

The system has three separate authentication scopes:

1. Platform Authentication.
2. Organization Authentication.
3. Employee Authentication.

All three use a shared authentication foundation for common security services. However, each account type has a separate identity, login entry point, credential identifier, session context, and authorization boundary.

### 2.1 Platform Authentication

Used by:

- Platform Owner.
- Platform Admin.
- Platform Support.

Platform accounts authenticate through the platform login interface using email address and password.

A Platform Account:

- Belongs to the platform access scope.
- Uses platform roles and permissions.
- Does not automatically belong to an organization.
- Does not automatically receive organization permissions.
- Must not automatically access private organization employee, attendance, leave, or payroll data.

### 2.2 Organization Authentication

Used by:

- Organization Owner.
- Organization Admin.
- HR.

Organization accounts authenticate through the organization login interface using email address and password.

Each Organization Account belongs to exactly one organization.

An Organization Account:

- Uses organization-level roles and permissions.
- Cannot switch between organizations.
- Cannot access another organization's private data.
- Does not automatically receive Platform permissions.
- Is separate from any Employee Account belonging to the same person.

Organization Accounts do not require an Employee Profile. An organization administrator may have an Organization Account without being represented as an employee.

### 2.3 Employee Authentication

Used by employees who need self-service access.

Employee Accounts authenticate through the employee login interface using phone number and password.

Each Employee Account:

- Is linked to exactly one Employee Profile.
- Belongs to exactly one organization through that Employee Profile.
- Can access only its associated employee's permitted records.
- Does not automatically receive organization administration permissions.
- Does not automatically receive Platform permissions.

Employee self-service includes permitted access to personal profile, attendance, leave, schedule, payroll, documents, notifications, and account settings.

### 2.4 Separate Accounts for People with Multiple Responsibilities

A person may hold more than one account type.

For example, a person who works as an HR officer and is also an employee of the same organization uses:

- One Organization Account with email and password.
- One Employee Account with phone number and password.
- One Employee Profile linked to the Employee Account.

These accounts have separate credentials, sessions, and authorization contexts.

The Organization Account does not automatically inherit employee self-service access. The Employee Account does not automatically inherit HR or administrative permissions.

A person who is both a Platform user and an organization employee also uses separate Platform and Employee Accounts.

No account-type conversion or permission inheritance is implied by a shared real-world person.

### Replace Section 3.1 — Employee Login

### 3.1 Employee Login

Employee login uses:

- Employee phone number.
- Password.

The backend must resolve the Employee Account using the submitted phone number and the applicable account lookup rules.

The Employee Account must be linked to an active Employee Profile.

The organization context must be derived from the verified Employee Profile relationship. A client-provided organization identifier must not be trusted as proof of tenant membership.

The backend must verify:

- The Employee Account exists.
- The Employee Account is active.
- The linked Employee Profile exists.
- The Employee Profile belongs to the expected organization.
- The Employee Profile is eligible for employee self-service access.

Employees must not use an optional email address as their login identifier.

### Replace Section 3.2 — HR and Administrative Access

### 3.2 HR and Administrative Login

HR and organization administrative users authenticate through the Organization login interface using:

- Organization Account email address.
- Password.

Their organization roles and permissions determine which administrative capabilities they can access.

An Organization Account is a separate identity from an Employee Account.

If an HR or administrative user is also an employee, that person must use a separate Employee Account for employee self-service.

The Organization Account must not be treated as the employee's login identity, and the Employee Account must not be treated as the administrative login identity.

### Replace Section 3.3 — Platform Login

### 3.3 Platform Login

Platform login uses:

- Platform Account email.
- Password.

Platform authentication must resolve only Platform Accounts.

Platform authentication must remain separate from Organization and Employee authentication, even when the same person holds accounts in multiple contexts.

### Replace Section 6.1 — Session Expiration

### 6.1 Session Expiration

The approved session policy is:

| Setting | Approved value |
|---|---|
| Access token lifetime | 15 minutes (recommended implementation value) |
| Absolute session lifetime | 30 days from login |
| Refresh behavior | Does not extend the absolute session deadline |

The 30-day session deadline is absolute.

Refreshing an access token, rotating a refresh token, or continued user activity must not extend the original session expiration time.

After the absolute deadline, the user must authenticate again.

Every session must retain its original account type and account ID throughout its lifetime.

### Replace Section 7 — Account Activation and Contact Verification

## 7. Account Activation and Contact Verification

### 7.1 Organization Account Creation

Organization Accounts are created through an authorized organization-member onboarding or invitation workflow.

The account must:

- Belong to exactly one organization.
- Use an email address as its login identifier.
- Receive an organization role through the approved role-assignment process.
- Have an explicit account status.
- Remain separate from any Employee Account.

An Organization Account does not require an Employee Profile.

### 7.2 Employee Account Creation

Employee Accounts are created through the employee onboarding workflow.

The workflow must:

1. Create or identify the Employee Profile.
2. Verify that the Employee Profile belongs to the correct organization.
3. Create an Employee Account.
4. Link the Employee Account to exactly one Employee Profile.
5. Set the Employee Account status to Pending Activation.
6. Generate a cryptographically secure activation token or OTP.
7. Store only a hash of the activation token where applicable.
8. Set an expiration time.
9. Deliver activation instructions through an approved verified contact channel.

An Employee Profile may exist without an Employee Account when employee login has not yet been enabled.

Employees cannot independently create Organization Accounts through public registration.

### 7.3 Employee Account Contact Requirements

Each Employee Account must have a verified phone number for login.

An employee email address may be stored as optional profile or contact information, but it is not the Employee Account login identifier.

Phone number normalization and uniqueness rules must follow the approved database constraints after the existing production data has been audited.

### 7.4 Invitation and Activation Token Rules

Invitation or activation tokens must:

- Be unpredictable.
- Be stored hashed.
- Be single-use.
- Expire after a defined period.
- Be invalidated after successful activation.
- Be invalidated when a replacement invitation is issued.
- Be protected against repeated attempts.

Recommended initial invitation expiration: 24 hours.

### 7.5 Employee Account Activation

When an employee receives a valid activation request:

1. Validate the activation token or OTP.
2. Verify that it has not expired or been used.
3. Verify the employee's required phone number.
4. Confirm the Employee Account-to-Employee Profile relationship.
5. Allow the employee to set a password.
6. Activate the Employee Account.
7. Invalidate the activation token or OTP.
8. Record the activation event.

The employee can then log in using the employee login interface with phone number and password.

### 7.6 Organization Account Activation

Organization Account activation must use its own invitation or activation workflow.

The activation process must verify the intended email address, organization membership, and authorized role assignment.

Organization Account activation must not create or activate an Employee Account automatically.

### 7.7 Invitation Delivery Failure

Delivery failure must not automatically delete the Employee Profile, Employee Account, or Organization Account.

The relevant account remains Pending Activation until successfully activated or administratively disabled.

Authorized users may request a replacement invitation. Issuing a replacement must invalidate the previous token.

### Replace Section 8.1 — Employee Account Recovery

### 8.1 Employee Account Recovery

Employee Accounts authenticate using phone number and password.

Employee password recovery must support employees who do not have an email address.

The recovery process should:

1. Accept the employee phone number and any required non-sensitive account lookup context.
2. Return a generic response that does not reveal account existence.
3. Resolve the Employee Account without trusting a client-provided organization ID as authorization proof.
4. Verify the employee's identity using an approved recovery method.
5. Generate a secure, single-use reset token or OTP.
6. Set an expiration time.
7. Deliver recovery instructions through an approved verified contact channel.
8. Validate the token or OTP before allowing a password change.
9. Invalidate the token or OTP after successful use.
10. Revoke applicable existing Employee Account sessions after a successful password reset.
11. Notify the account owner through an available verified contact channel.

The final recovery verification and delivery method remains an implementation decision.

### Add Section 8.3 — Organization Account Recovery

### 8.3 Organization Account Recovery

Organization Accounts use email and password authentication.

Organization Account recovery must:

- Resolve the Organization Account independently of Employee Accounts.
- Verify the account owner's registered email through an approved recovery method.
- Use single-use, expiring recovery tokens.
- Store recovery tokens securely.
- Return generic public responses.
- Revoke applicable Organization Account sessions after a successful password reset.
- Record the recovery event.

Organization Account recovery must not reset or modify a separate Employee Account belonging to the same person.

### Replace Section 12 — Account and Employment Lifecycle Separation

## 12. Account and Employment Lifecycle Separation

Authentication account status and employee employment status are separate concepts.

The three account types also have independent account lifecycles.

Examples:

- Terminating employment does not mean the Employee Profile or historical records should be deleted.
- Terminating employment must trigger the approved Employee Account access restriction.
- Suspending an Employee Account must not automatically suspend a separate Organization Account.
- Suspending an Organization Account must not automatically suspend a separate Employee Account.
- Suspending a Platform Account must not automatically suspend accounts held in other contexts.
- Historical attendance, payroll, leave, and employment records must remain preserved according to retention rules.

The Employee Account lifecycle must be coordinated with the Employee Profile employment lifecycle.

The Organization Account lifecycle must be managed through organization membership and access administration.

### Replace Section 13 — Authentication and Authorization Separation

## 13. Authentication and Authorization Separation

Authentication establishes:

- Which account type is making the request.
- The account ID.
- Whether the account is valid and active.
- Which authentication context applies.
- Whether the session is valid.
- The organization context when applicable.

The account type must be explicit and immutable within a session.

Authentication does not grant unrestricted access to resources.

Authorization must separately determine:

- Whether the account has the required permission.
- Whether the account belongs to the required organization.
- Whether an Employee Account is accessing its own Employee Profile.
- Whether the account can access the requested resource.
- Whether the requested operation is permitted.
- Whether the account can access the organization administration interface.

An Employee Account must never be evaluated as an Organization Account.

An Organization Account must never be evaluated as an Employee Account.

A Platform Account must never inherit Organization or Employee permissions.

Every protected backend operation must enforce authorization independently of frontend route protection.

### Update the Section 16 Approval Criteria

Replace the existing approval criteria bullets with:

- Platform, Organization, and Employee authentication scopes are defined.
- Platform and Organization login use email and password.
- Employee login uses phone number and password.
- HR/Admin access uses a separate Organization Account.
- Employee self-service uses a separate Employee Account.
- Employee Accounts are linked to Employee Profiles.
- Organization Accounts may exist without Employee Profiles.
- Account and session isolation is established.
- The 30-day absolute session lifetime is documented.
- Refresh activity does not extend the absolute session deadline.
- Account activation and recovery are defined separately for each applicable account type.
- Authentication and authorization responsibilities are separated.
- Remaining implementation decisions are recorded.