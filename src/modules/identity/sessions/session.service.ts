import mongoose, { Types } from "mongoose";
import { randomUUID } from "node:crypto";

import { SessionModel } from "./session.model";

import {
  RefreshTokenModel,
  createRefreshTokenLedgerRecord,
  generateRefreshToken,
  hashRefreshToken,
} from "./refresh-token.service";

import type {
  CreateSessionInput,
  CreatedSessionResult,
  RevokeAccountSessionsInput,
  RevokeSessionInput,
} from "./session.types";

export const SESSION_ABSOLUTE_LIFETIME_MS =
  30 * 24 * 60 * 60 * 1000;

function toObjectId(value: Types.ObjectId | string): Types.ObjectId {
  if (value instanceof Types.ObjectId) {
    return value;
  }

  if (!Types.ObjectId.isValid(value)) {
    throw new Error("Invalid MongoDB ObjectId.");
  }

  return new Types.ObjectId(value);
}

function validateSessionContext(input: CreateSessionInput): void {
  if (
    input.accountType === "organization" ||
    input.accountType === "employee"
  ) {
    if (!input.organizationId) {
      throw new Error(
        "Organization and employee sessions require an organization ID.",
      );
    }
  }

  if (input.accountType === "platform" && input.organizationId) {
    throw new Error(
      "Platform sessions cannot contain an organization ID.",
    );
  }
}

export class SessionService {
  /**
   * Creates a persistent session and its initial refresh-token ledger entry.
   *
   * The absolute expiration is calculated once at login.
   * Refresh operations must never extend this deadline.
   */
  async createSession(
    input: CreateSessionInput,
  ): Promise<CreatedSessionResult> {
    validateSessionContext(input);

    const accountId = toObjectId(input.accountId);

    const organizationId = input.organizationId
      ? toObjectId(input.organizationId)
      : undefined;

    const now = new Date();

    const expiresAt = new Date(
      now.getTime() + SESSION_ABSOLUTE_LIFETIME_MS,
    );

    const sessionId = new Types.ObjectId();
    const tokenFamilyId = randomUUID();

    const refreshToken = generateRefreshToken();
    const refreshTokenHash = hashRefreshToken(refreshToken);

    const transaction = await mongoose.startSession();

    try {
      await transaction.withTransaction(async () => {
        await SessionModel.create(
          [
            {
              _id: sessionId,
              accountType: input.accountType,
              accountId,

              ...(organizationId
                ? { organizationId }
                : {}),

              refreshTokenHash,
              tokenFamilyId,
              lastUsedAt: now,
              expiresAt,

              ...(input.userAgent !== undefined
                ? { userAgent: input.userAgent }
                : {}),

              ...(input.ipAddress !== undefined
                ? { ipAddress: input.ipAddress }
                : {}),
            },
          ],
          { session: transaction },
        );

        await createRefreshTokenLedgerRecord(
          {
            sessionId,
            tokenFamilyId,
            tokenHash: refreshTokenHash,
            expiresAt,
          },
          transaction,
        );
      });

      return {
        sessionId,
        refreshToken,
        expiresAt,
      };
    } finally {
      await transaction.endSession();
    }
  }

  /**
   * Revokes one session and all refresh-token ledger entries
   * belonging to its token family.
   *
   * The operation is account-scoped and transactional.
   */
  async revokeSession(
    input: RevokeSessionInput,
  ): Promise<boolean> {
    const sessionId = toObjectId(input.sessionId);
    const accountId = toObjectId(input.accountId);
    const now = new Date();

    const transaction = await mongoose.startSession();

    let revoked = false;

    try {
      await transaction.withTransaction(async () => {
        revoked = false;

        const session = await SessionModel.findOne({
          _id: sessionId,
          accountType: input.accountType,
          accountId,
          revokedAt: { $exists: false },
        })
          .select("_id tokenFamilyId")
          .session(transaction);

        if (!session) {
          return;
        }

        const result = await SessionModel.updateOne(
          {
            _id: session._id,
            accountType: input.accountType,
            accountId,
            revokedAt: { $exists: false },
          },
          {
            $set: {
              revokedAt: now,
              revocationReason: input.reason,
            },
          },
          { session: transaction },
        );

        if (result.modifiedCount !== 1) {
          return;
        }

        await RefreshTokenModel.updateMany(
          {
            tokenFamilyId: session.tokenFamilyId,
            revokedAt: { $exists: false },
          },
          {
            $set: {
              revokedAt: now,
            },
          },
          { session: transaction },
        );

        revoked = true;
      });

      return revoked;
    } finally {
      await transaction.endSession();
    }
  }

  /**
   * Revokes every session belonging to one account.
   *
   * All corresponding refresh-token ledger entries are also revoked.
   *
   * Optionally preserves one session, for example when implementing
   * logout-all-except-current-session.
   *
   * Returns the number of sessions revoked.
   */
  async revokeAllAccountSessions(
    input: RevokeAccountSessionsInput,
  ): Promise<number> {
    const accountId = toObjectId(input.accountId);
    const now = new Date();

    const transaction = await mongoose.startSession();

    let revokedCount = 0;

    try {
      await transaction.withTransaction(async () => {
        revokedCount = 0;

        const filter: Record<string, unknown> = {
          accountType: input.accountType,
          accountId,
          revokedAt: { $exists: false },
        };

        if (input.exceptSessionId) {
          filter._id = {
            $ne: toObjectId(input.exceptSessionId),
          };
        }

        const sessions = await SessionModel.find(filter)
          .select("_id tokenFamilyId")
          .session(transaction)
          .lean();

        if (sessions.length === 0) {
          return;
        }

        const tokenFamilyIds = [
          ...new Set(
            sessions.map((session) => session.tokenFamilyId),
          ),
        ];

        const result = await SessionModel.updateMany(
          {
            _id: {
              $in: sessions.map((session) => session._id),
            },
            accountType: input.accountType,
            accountId,
            revokedAt: { $exists: false },
          },
          {
            $set: {
              revokedAt: now,
              revocationReason: input.reason,
            },
          },
          { session: transaction },
        );

        if (result.modifiedCount === 0) {
          return;
        }

        await RefreshTokenModel.updateMany(
          {
            tokenFamilyId: {
              $in: tokenFamilyIds,
            },
            revokedAt: { $exists: false },
          },
          {
            $set: {
              revokedAt: now,
            },
          },
          { session: transaction },
        );

        revokedCount = result.modifiedCount;
      });

      return revokedCount;
    } finally {
      await transaction.endSession();
    }
  }

  /**
   * Checks whether a session is still active.
   */
  async isSessionActive(
    sessionId: Types.ObjectId | string,
  ): Promise<boolean> {
    const id = toObjectId(sessionId);
    const now = new Date();

    const session = await SessionModel.exists({
      _id: id,
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
    });

    return Boolean(session);
  }

  /**
   * Returns active sessions for an account.
   * Never returns refresh-token hashes.
   */
  async getActiveAccountSessions(
    accountType: CreateSessionInput["accountType"],
    accountIdValue: Types.ObjectId | string,
  ) {
    const accountId = toObjectId(accountIdValue);
    const now = new Date();

    return SessionModel.find({
      accountType,
      accountId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
    })
      .select(
        "_id accountType accountId organizationId tokenFamilyId lastUsedAt expiresAt userAgent ipAddress createdAt",
      )
      .sort({ lastUsedAt: -1 })
      .lean();
  }
}

export const sessionService = new SessionService();
