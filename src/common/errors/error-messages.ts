export const ERROR_MESSAGES = {
  // General
  VALIDATION_ERROR: "Please check the submitted information.",
  INVALID_JSON: "The request body contains invalid JSON.",
  INVALID_ID: "The provided ID is invalid.",
  NOT_FOUND: "The requested resource was not found.",
  CONFLICT: "This operation conflicts with the current resource state.",
  RATE_LIMIT_EXCEEDED: "Too many requests. Please try again later.",
  INTERNAL_SERVER_ERROR: "An unexpected error occurred.",
  SERVICE_UNAVAILABLE: "The service is temporarily unavailable.",
  ROUTE_NOT_FOUND: "The requested API endpoint was not found.",
  TOKEN_REVOKED: "Your session is no longer valid. Please log in again.",

  CORS_ORIGIN_NOT_ALLOWED: "This origin is not allowed to access the API.",
  CRON_SECRET_NOT_CONFIGURED: "The scheduled task is temporarily unavailable.",
  PAYLOAD_TOO_LARGE: "The request body is too large.",
  CSRF_VALIDATION_FAILED:
  "The request origin could not be verified. Please refresh and try again.",
  

  // Authentication
  UNAUTHENTICATED: "Authentication is required.",
  INVALID_CREDENTIALS: "The email, phone number, or password is incorrect.",
  INVALID_TOKEN: "The authentication token is invalid.",
  TOKEN_EXPIRED: "Your session has expired. Please log in again.",

  // Authorization
  PERMISSION_DENIED: "You do not have permission to perform this action.",
  ROLE_NOT_ALLOWED: "Your account role does not allow this action.",


  // Password management
  INCORRECT_CURRENT_PASSWORD: "The current password is incorrect.",
  PASSWORD_UNCHANGED: "The new password must be different from the current password.",
  PASSWORD_UPDATE_CONFLICT: "The password could not be updated. Please try again.",
  RESET_REQUEST_NOT_FOUND: "The pending password reset request was not found.",
  RESET_REQUEST_FINALIZATION_FAILED:
    "The password was updated, but the reset request could not be finalized. Admin intervention is required.",


  // Organizations
  ORGANIZATION_NOT_FOUND: "The organization was not found.",
  ORGANIZATION_ALREADY_EXISTS: "An organization with these details already exists.",
  ORGANIZATION_SUSPENDED: "This organization is currently suspended.",

  // Employees
  EMPLOYEE_NOT_FOUND: "The employee was not found.",
  EMPLOYEE_ALREADY_EXISTS: "An employee with these details already exists.",
  EMPLOYEE_INACTIVE: "This employee account is inactive.",

  // Permissions
  INVALID_PERMISSION: "The requested permission is invalid.",
  MODERATOR_PERMISSION_REQUIRED: "Moderator permission is required for this action.",

  // Attendance
  ATTENDANCE_ALREADY_EXISTS: "Attendance has already been recorded for this action.",
  OUTSIDE_GEOFENCE: "You are outside the permitted attendance location.",
  CHECKOUT_TOO_EARLY: "You cannot check out yet.",

  // Database
  DATABASE_VALIDATION_ERROR: "The submitted information could not be saved.",
  DATABASE_UNAVAILABLE: "The database is temporarily unavailable.",
  RESOURCE_VERSION_CONFLICT: "This resource was modified by another operation.",
  DUPLICATE_RESOURCE: "A resource with these details already exists.",
} as const;
