import type { Types } from "mongoose";
import type {
  SessionAccountType,
  SessionRevocationReason,
} from "./session.model";

export interface CreateSessionInput {
  accountType: SessionAccountType;
  accountId: Types.ObjectId | string;
  organizationId?: Types.ObjectId | string;
  userAgent?: string;
  ipAddress?: string;
}

export interface SessionAccountIdentity {
  accountType: SessionAccountType;
  accountId: Types.ObjectId | string;
}

export interface SessionRequestMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface RevokeSessionInput {
  sessionId: Types.ObjectId | string;
  accountType: SessionAccountType;
  accountId: Types.ObjectId | string;
  reason: SessionRevocationReason;
}

export interface RevokeAccountSessionsInput {
  accountType: SessionAccountType;
  accountId: Types.ObjectId | string;
  reason: SessionRevocationReason;
  exceptSessionId?: Types.ObjectId | string;
}

export interface CreatedSessionResult {
  sessionId: Types.ObjectId;
  refreshToken: string;
  expiresAt: Date;
}

export interface RotatedRefreshTokenResult {
  sessionId: Types.ObjectId;
  accountType: SessionAccountType;
  accountId: Types.ObjectId;
  organizationId?: Types.ObjectId;
  refreshToken: string;
  expiresAt: Date;
}

export interface RefreshTokenLedgerRecord {
  sessionId: Types.ObjectId;
  tokenFamilyId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class InvalidSessionError extends Error {
  constructor(message = "Session is invalid or expired.") {
    super(message);
    this.name = "InvalidSessionError";
  }
}

export class RefreshTokenReuseError extends Error {
  constructor(
    message = "Refresh token reuse detected. The session family has been revoked.",
  ) {
    super(message);
    this.name = "RefreshTokenReuseError";
  }
}

export class SessionOwnershipError extends Error {
  constructor(message = "Session does not belong to this account.") {
    super(message);
    this.name = "SessionOwnershipError";
  }
}