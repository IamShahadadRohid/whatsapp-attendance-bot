import { createHash, randomBytes } from "node:crypto";
import mongoose, {
  Schema,
  type InferSchemaType,
  type Model,
  type Types,
} from "mongoose";

import { SessionModel } from "./session.model";

import {
  InvalidSessionError,
  RefreshTokenReuseError,
} from "./session.types";

import type { RotatedRefreshTokenResult } from "./session.types";

const REFRESH_TOKEN_BYTES = 64;

interface CreateRefreshTokenLedgerInput {
  sessionId: Types.ObjectId;
  tokenFamilyId: string;
  tokenHash: string;
  expiresAt: Date;
}

const refreshTokenSchema = new Schema(
  {
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: "Session",
      required: true,
      immutable: true,
    },

    tokenFamilyId: {
      type: String,
      required: true,
      immutable: true,
    },

    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },

    expiresAt: {
      type: Date,
      required: true,
      immutable: true,
    },

    usedAt: {
      type: Date,
      default: undefined,
    },

    revokedAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "refresh_tokens",
  },
);

refreshTokenSchema.index(
  { sessionId: 1, createdAt: -1 },
  { name: "refresh_token_session_history" },
);

refreshTokenSchema.index(
  { tokenFamilyId: 1, usedAt: 1, revokedAt: 1 },
  { name: "refresh_token_family_status" },
);

type RefreshTokenLedger = InferSchemaType<
  typeof refreshTokenSchema
>;

export const RefreshTokenModel: Model<RefreshTokenLedger> =
  (mongoose.models.RefreshToken as
    | Model<RefreshTokenLedger>
    | undefined) ??
  mongoose.model<RefreshTokenLedger>(
    "RefreshToken",
    refreshTokenSchema,
  );

/**
 * Generates a high-entropy opaque refresh token.
 *
 * The raw token must only be returned to the caller so it can be
 * delivered through the Secure, HttpOnly cookie.
 */
export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");
}

/**
 * Hashes a refresh token for database storage.
 *
 * SHA-256 is appropriate here because refresh tokens are randomly
 * generated high-entropy secrets, not human-chosen passwords.
 */
export function hashRefreshToken(token: string): string {
  if (
    typeof token !== "string" ||
    token.length < 40 ||
    token.length > 512
  ) {
    throw new InvalidSessionError("Invalid refresh token.");
  }

  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

/**
 * Creates the initial refresh-token ledger entry.
 *
 * This helper is called from SessionService inside the same MongoDB
 * transaction that creates the session.
 */
export async function createRefreshTokenLedgerRecord(
  input: CreateRefreshTokenLedgerInput,
  transaction: mongoose.ClientSession,
): Promise<void> {
  await RefreshTokenModel.create(
    [
      {
        sessionId: input.sessionId,
        tokenFamilyId: input.tokenFamilyId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    ],
    { session: transaction },
  );
}

export class RefreshTokenService {
  /**
   * Rotates a refresh token.
   *
   * The operation:
   * 1. Finds the presented token in the token ledger.
   * 2. Detects previously consumed tokens.
   * 3. Confirms the session is active and not expired.
   * 4. Marks the presented token as consumed.
   * 5. Replaces the session's current token hash.
   * 6. Stores the new token hash in the ledger.
   *
   * These changes happen inside one MongoDB transaction.
   */
  async rotateRefreshToken(
    rawRefreshToken: string,
  ): Promise<RotatedRefreshTokenResult> {
    const presentedTokenHash = hashRefreshToken(rawRefreshToken);

    const nextRefreshToken = generateRefreshToken();
    const nextRefreshTokenHash = hashRefreshToken(nextRefreshToken);

    const now = new Date();

    const transaction = await mongoose.startSession();

    let result: RotatedRefreshTokenResult | undefined;
    let reuseDetected = false;
    let invalidToken = false;

    try {
      await transaction.withTransaction(async () => {
        result = undefined;
        reuseDetected = false;
        invalidToken = false;

        const tokenRecord = await RefreshTokenModel.findOne({
          tokenHash: presentedTokenHash,
        })
          .select("+tokenHash")
          .session(transaction);

        if (!tokenRecord) {
          invalidToken = true;
          return;
        }

        // A token already consumed or revoked is being reused.
        if (tokenRecord.usedAt || tokenRecord.revokedAt) {
          reuseDetected = true;

          await this.revokeTokenFamily(
            tokenRecord.tokenFamilyId,
            now,
            transaction,
          );

          return;
        }

        if (tokenRecord.expiresAt.getTime() <= now.getTime()) {
          invalidToken = true;
          return;
        }

        const session = await SessionModel.findOne({
          _id: tokenRecord.sessionId,
          tokenFamilyId: tokenRecord.tokenFamilyId,
          refreshTokenHash: presentedTokenHash,
          revokedAt: { $exists: false },
          expiresAt: { $gt: now },
        })
          .select("+refreshTokenHash")
          .session(transaction);

        if (!session) {
          // The ledger token is not the current active token.
          // Treat this as a security event and revoke the family.
          reuseDetected = true;

          await this.revokeTokenFamily(
            tokenRecord.tokenFamilyId,
            now,
            transaction,
          );

          return;
        }

        // Mark the presented token as consumed.
        const consumedToken = await RefreshTokenModel.updateOne(
          {
            _id: tokenRecord._id,
            usedAt: { $exists: false },
            revokedAt: { $exists: false },
          },
          {
            $set: {
              usedAt: now,
            },
          },
          { session: transaction },
        );

        if (consumedToken.modifiedCount !== 1) {
          reuseDetected = true;

          await this.revokeTokenFamily(
            tokenRecord.tokenFamilyId,
            now,
            transaction,
          );

          return;
        }

        // Replace only the current token hash.
        // The absolute session expiry is never extended.
        const updatedSession = await SessionModel.findOneAndUpdate(
          {
            _id: session._id,
            refreshTokenHash: presentedTokenHash,
            tokenFamilyId: tokenRecord.tokenFamilyId,
            revokedAt: { $exists: false },
            expiresAt: { $gt: now },
          },
          {
            $set: {
              refreshTokenHash: nextRefreshTokenHash,
              lastUsedAt: now,
            },
          },
          {
            new: true,
            session: transaction,
          },
        ).select("+refreshTokenHash");

        if (!updatedSession) {
          // The token was consumed but the session could not be rotated.
          // Revoke the family rather than risk accepting inconsistent state.
          reuseDetected = true;

          await this.revokeTokenFamily(
            tokenRecord.tokenFamilyId,
            now,
            transaction,
          );

          return;
        }

        // Store the newly issued token hash.
        await createRefreshTokenLedgerRecord(
          {
            sessionId: updatedSession._id,
            tokenFamilyId: updatedSession.tokenFamilyId,
            tokenHash: nextRefreshTokenHash,
            expiresAt: updatedSession.expiresAt,
          },
          transaction,
        );

        result = {
          sessionId: updatedSession._id,
          accountType: updatedSession.accountType,
          accountId: updatedSession.accountId,
          ...(updatedSession.organizationId
            ? {
                organizationId: updatedSession.organizationId,
              }
            : {}),
          refreshToken: nextRefreshToken,
          expiresAt: updatedSession.expiresAt,
        };
      });
    } finally {
      await transaction.endSession();
    }

    // Throw only after the transaction has committed.
    // This ensures family revocation is not rolled back.
    if (reuseDetected) {
      throw new RefreshTokenReuseError();
    }

    if (invalidToken || !result) {
      throw new InvalidSessionError();
    }

    return result;
  }

  /**
   * Revokes all sessions and refresh-token ledger entries in a family.
   */
  private async revokeTokenFamily(
    tokenFamilyId: string,
    revokedAt: Date,
    transaction: mongoose.ClientSession,
  ): Promise<void> {
    await SessionModel.updateMany(
      {
        tokenFamilyId,
        revokedAt: { $exists: false },
      },
      {
        $set: {
          revokedAt,
          revocationReason: "refresh_token_reuse",
        },
      },
      { session: transaction },
    );

    await RefreshTokenModel.updateMany(
      {
        tokenFamilyId,
        revokedAt: { $exists: false },
      },
      {
        $set: {
          revokedAt,
        },
      },
      { session: transaction },
    );
  }
}

export const refreshTokenService = new RefreshTokenService();
