# Permission Matrix

**Status:** Template — Not Approved for Implementation

## 1. Purpose

This document provides a structured way to define which roles can perform which actions within the Workforce SaaS.

It will become the reference for the approved role and permission design.

**Important:** This matrix is currently a template. `TBD` values must not be treated as granted or denied permissions. No implementation authorization rules should be derived from this document until the matrix is reviewed and approved.

## 2. Authorization Principles

The permission matrix must follow these principles:

1. Platform, Organization, and Employee authorization contexts must remain separate.
2. Platform permissions and Organization permissions must never be inherited across account types.
3. Organization permissions apply only within the authenticated Organization Account's own organization.
4. Employee self-service permissions apply only to the authenticated Employee Account's linked Employee Profile.
5. Employee Accounts do not receive Organization roles.
6. Organization Accounts do not automatically receive Employee self-service access.
7. A person who needs both employee and organization administrative access uses separate accounts.
8. Roles are collections of permissions within their own authorization context.
9. Backend authorization is mandatory for every protected action.
10. Resource ownership and organization scope must be checked independently of role permissions.
11. A Platform role must not automatically grant Organization or Employee permissions.

## 6. Role Design Requirements

The final matrix must define permissions separately for each approved account type and authorization context.

### Platform roles

Approved Platform role names:

- Owner.
- Admin.
- Support.

These roles apply only to Platform Accounts.

### Organization roles

Approved Organization role names:

- Owner.
- Admin.
- HR.

These roles apply only to Organization Accounts.

### Employee self-service

Employee is an account type and self-service authorization context, not an Organization role.

Employee self-service permissions apply to the Employee Account's own linked Employee Profile.

An Employee Account cannot receive an Organization role.

If an employee also performs HR or administrative duties, the person must use a separate Organization Account for those duties.

The two accounts must have separate credentials, sessions, and permissions.

## 9. Open Decisions

Before completing the matrix, the following decisions must be made:

1. Final permission catalogue for Platform Accounts.
2. Final permission catalogue for Organization Accounts.
3. Exact employee self-service capabilities.
4. Whether one Organization Account can hold multiple Organization roles.
5. Whether organizations can create custom Organization roles.
6. Whether roles can inherit permissions from other roles.
7. Whether direct permission assignment is supported.
8. Which roles can assign permissions to other Organization Accounts.
9. Which ownership operations are protected.
10. Which actions require additional approval.
11. Whether Platform Support can access organization resources under a controlled, reason-recorded, audited process.
12. Whether permission restrictions can apply to specific departments or assigned resources.