
import jwt, {
  JsonWebTokenError,
  type JwtPayload,
} from "jsonwebtoken";

import { env } from "../../../config/env.js";
import { APP_NAME } from "../../../constants/app.constants.js";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const ACCESS_TOKEN_ALGORITHM = "HS256" as const;
const MAX_FUTURE_IAT_SKEW_SECONDS = 60;

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export type AccessTokenAccountType =
  | "platform"
  | "organization"
  | "employee";

interface BaseAccessTokenInput {
  accountId: string;
  sessionId: string;
}

export type IssueAccessTokenInput =
  | (BaseAccessTokenInput & {
      accountType: "platform";
      organizationId?: never;
    })
  | (BaseAccessTokenInput & {
      accountType: "organization" | "employee";
      organizationId: string;
    });

export interface AccessTokenClaims extends JwtPayload {
  accountType: AccessTokenAccountType;
  accountId: string;
  sessionId: string;
  sub: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  organizationId?: string;
}

function isValidObjectId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    OBJECT_ID_PATTERN.test(value)
  );
}

function validateIssueInput(
  input: IssueAccessTokenInput,
): void {
  if (!isValidObjectId(input.accountId)) {
    throw new Error("Invalid access-token account ID.");
  }

  if (!isValidObjectId(input.sessionId)) {
    throw new Error("Invalid access-token session ID.");
  }

  if (
    input.accountType === "platform" &&
    "organizationId" in input
  ) {
    throw new Error(
      "Platform access tokens cannot contain an organization ID.",
    );
  }

  if (
    (input.accountType === "organization" ||
      input.accountType === "employee") &&
    !isValidObjectId(input.organizationId)
  ) {
    throw new Error(
      "A valid organization ID is required for this account type.",
    );
  }
}

/**
 * Issues a short-lived access token for an authenticated session.
 *
 * Permissions are deliberately excluded. They are resolved
 * independently by the authorization layer.
 */
export function issueAccessToken(
  input: IssueAccessTokenInput,
): string {
  validateIssueInput(input);

  const payload = {
    accountType: input.accountType,
    accountId: input.accountId,
    sessionId: input.sessionId,
    ...(input.accountType !== "platform"
      ? { organizationId: input.organizationId }
      : {}),
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: ACCESS_TOKEN_ALGORITHM,
    subject: input.accountId,
    issuer: APP_NAME,
    audience: APP_NAME,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

/**
 * Verifies the JWT signature and standard claims,
 * then validates the authentication context.
 *
 * Session-state and authorization checks remain mandatory
 * in their respective middleware and service layers.
 */
export function verifyAccessToken(
  token: string,
): AccessTokenClaims {
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    algorithms: [ACCESS_TOKEN_ALGORITHM],
    issuer: APP_NAME,
    audience: APP_NAME,
  });

  if (typeof decoded === "string") {
    throw new JsonWebTokenError(
      "Invalid access-token payload.",
    );
  }

  const payload = decoded as JwtPayload & {
    accountType?: unknown;
    accountId?: unknown;
    sessionId?: unknown;
    organizationId?: unknown;
  };

  const {
    accountType,
    accountId,
    sessionId,
    organizationId,
    sub,
    iat,
    exp,
  } = payload;

  if (
    accountType !== "platform" &&
    accountType !== "organization" &&
    accountType !== "employee"
  ) {
    throw new JsonWebTokenError(
      "Unsupported access-token account type.",
    );
  }

  if (
    !isValidObjectId(accountId) ||
    !isValidObjectId(sub) ||
    accountId !== sub
  ) {
    throw new JsonWebTokenError(
      "Invalid access-token account identity.",
    );
  }

  if (!isValidObjectId(sessionId)) {
    throw new JsonWebTokenError(
      "Invalid access-token session identity.",
    );
  }

  const now = Math.floor(Date.now() / 1000);

  if (
    typeof iat !== "number" ||
    !Number.isInteger(iat) ||
    typeof exp !== "number" ||
    !Number.isInteger(exp) ||
    iat > now + MAX_FUTURE_IAT_SKEW_SECONDS ||
    exp <= iat ||
    exp - iat > ACCESS_TOKEN_TTL_SECONDS
  ) {
    throw new JsonWebTokenError(
      "Invalid access-token lifetime claims.",
    );
  }

  if (accountType === "platform") {
    if (organizationId !== undefined) {
      throw new JsonWebTokenError(
        "Platform access tokens cannot contain organization context.",
      );
    }
  } else if (!isValidObjectId(organizationId)) {
    throw new JsonWebTokenError(
      "Organization context is required for this account type.",
    );
  }

  return {
    accountType,
    accountId,
    sessionId,
    sub,
    iss: APP_NAME,
    aud: APP_NAME,
    iat,
    exp,
    ...(organizationId !== undefined
      ? { organizationId }
      : {}),
  };
}
