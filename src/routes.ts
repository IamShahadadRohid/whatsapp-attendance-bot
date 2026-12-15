import { Router } from "express";

import { authRouter } from "./modules/auth/auth.routes.js";

import { employeeRouter } from "./modules/employees/employee.routes.js";
import { scheduleRouter } from "./modules/schedules/schedule.routes.js";
import { attendanceRouter } from "./modules/attendance/attendance.routes.js";
import { employeeAttendanceRouter } from "./modules/attendance/employee-attendance.routes.js";

import platformAuthRouter from "./modules/platform/auth/platform-auth.routes.js";
import platformUsersRouter from "./modules/platform/users/platform-user.routes.js";
import platformOrganizationsRouter from "./modules/platform/organizations/platform-organization.routes.js";
import platformDashboardRouter from "./modules/platform/dashboard/platform-dashboard.routes.js";

import { organizationMembershipRouter } from "./modules/organizations/members/organization-membership.routes.js";
import { organizationSettingsRouter } from "./modules/organizations/settings/organization-settings.routes.js";
import { accountRouter } from "./modules/accounts/account.routes.js";
import { employeeProfileRouter } from "./modules/employees/employee-profile.routes.js";
import {
  identityAuthenticationRouter,
} from "./modules/identity/authentication/authentication.routes.js";

export const apiRouter = Router();

// Platform routes.
apiRouter.use("/platform/auth", platformAuthRouter);
apiRouter.use("/platform/users", platformUsersRouter);
apiRouter.use("/platform/organizations", platformOrganizationsRouter);
apiRouter.use("/platform/dashboard", platformDashboardRouter);


// New identity-based authentication.
apiRouter.use(
  "/identity/auth",
  identityAuthenticationRouter,
);

// Account routes.
apiRouter.use("/account", accountRouter);

// Organization-scoped employee management.
apiRouter.use(
  "/organizations/:organizationId/employees",
  employeeRouter,
);

// Organization membership management.
apiRouter.use("/organizations", organizationMembershipRouter);

// Organization settings.
apiRouter.use("/organizations", organizationSettingsRouter);

// Organization application routes.
apiRouter.use("/auth", authRouter);

apiRouter.use(
  "/organizations/:organizationId/schedules",
  scheduleRouter,
);

apiRouter.use(
  "/organizations/:organizationId/attendance",
  attendanceRouter,
);

// Employee self-service profile routes.
apiRouter.use("/employee/profile", employeeProfileRouter);

// Employee self-service attendance routes.
apiRouter.use("/employee/attendance", employeeAttendanceRouter);