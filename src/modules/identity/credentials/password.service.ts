import { randomBytes } from "node:crypto";

import {
  argon2id,
  argon2Verify,
} from "hash-wasm";

export const PASSWORD_POLICY = {
  minimumLength: 8,
  maximumLength: 128,
} as const;

/**
 * Initial Argon2id parameters.
 *
 * memorySize is measured in KiB by hash-wasm.
 * These values must be benchmarked on the production
 * application server before production rollout.
 */
export const ARGON2_PARAMETERS = {
  parallelism: 1,
  iterations: 2,
  memorySize: 19 * 1024,
  hashLength: 32,
  saltLength: 16,
} as const;

const ARGON2_VERSION = 19;

const ARGON2_ENCODED_HASH_PATTERN =
  /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/;

export class PasswordPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasswordPolicyError";
  }
}

export interface PasswordVerificationResult {
  valid: boolean;
  needsRehash: boolean;
}

interface ParsedArgon2Hash {
  version: number;
  memorySize: number;
  iterations: number;
  parallelism: number;
  saltLength: number;
  hashLength: number;
}

function validateNewPassword(password: string): void {
  if (typeof password !== "string") {
    throw new PasswordPolicyError(
      "Password must be a string.",
    );
  }

  const characterLength = [...password].length;

  if (characterLength < PASSWORD_POLICY.minimumLength) {
    throw new PasswordPolicyError(
      `Password must contain at least ${PASSWORD_POLICY.minimumLength} characters.`,
    );
  }

  if (characterLength > PASSWORD_POLICY.maximumLength) {
    throw new PasswordPolicyError(
      `Password cannot exceed ${PASSWORD_POLICY.maximumLength} characters.`,
    );
  }
}

function parseEncodedArgon2Hash(
  encodedHash: string,
): ParsedArgon2Hash | null {
  const match = ARGON2_ENCODED_HASH_PATTERN.exec(encodedHash);

  if (!match) {
    return null;
  }

  const [
    ,
    versionValue,
    memoryValue,
    iterationsValue,
    parallelismValue,
    encodedSalt,
    encodedDigest,
  ] = match;

  if (
    !versionValue ||
    !memoryValue ||
    !iterationsValue ||
    !parallelismValue ||
    !encodedSalt ||
    !encodedDigest
  ) {
    return null;
  }

  try {
    const salt = Buffer.from(encodedSalt, "base64");
    const digest = Buffer.from(encodedDigest, "base64");

    if (salt.length === 0 || digest.length === 0) {
      return null;
    }

    return {
      version: Number(versionValue),
      memorySize: Number(memoryValue),
      iterations: Number(iterationsValue),
      parallelism: Number(parallelismValue),
      saltLength: salt.length,
      hashLength: digest.length,
    };
  } catch {
    return null;
  }
}

function passwordHashNeedsRehash(
  encodedHash: string,
): boolean {
  const parsed = parseEncodedArgon2Hash(encodedHash);

  if (!parsed) {
    return true;
  }

  return (
    parsed.version !== ARGON2_VERSION ||
    parsed.memorySize !== ARGON2_PARAMETERS.memorySize ||
    parsed.iterations !== ARGON2_PARAMETERS.iterations ||
    parsed.parallelism !== ARGON2_PARAMETERS.parallelism ||
    parsed.saltLength !== ARGON2_PARAMETERS.saltLength ||
    parsed.hashLength !== ARGON2_PARAMETERS.hashLength
  );
}

export async function hashPassword(
  password: string,
): Promise<string> {
  validateNewPassword(password);

  const salt = randomBytes(ARGON2_PARAMETERS.saltLength);

  const encodedHash = await argon2id({
    password,
    salt,
    parallelism: ARGON2_PARAMETERS.parallelism,
    iterations: ARGON2_PARAMETERS.iterations,
    memorySize: ARGON2_PARAMETERS.memorySize,
    hashLength: ARGON2_PARAMETERS.hashLength,
    outputType: "encoded",
  });

  if (
    typeof encodedHash !== "string" ||
    !encodedHash.startsWith("$argon2id$")
  ) {
    throw new Error(
      "Password hashing did not produce a valid encoded Argon2id hash.",
    );
  }

  return encodedHash;
}

export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<PasswordVerificationResult> {
  if (
    typeof password !== "string" ||
    typeof encodedHash !== "string" ||
    encodedHash.length === 0
  ) {
    return {
      valid: false,
      needsRehash: false,
    };
  }

  if (!encodedHash.startsWith("$argon2id$")) {
    return {
      valid: false,
      needsRehash: false,
    };
  }

  try {
    const valid = await argon2Verify({
      password,
      hash: encodedHash,
    });

    if (!valid) {
      return {
        valid: false,
        needsRehash: false,
      };
    }

    return {
      valid: true,
      needsRehash: passwordHashNeedsRehash(encodedHash),
    };
  } catch {
    // Invalid or unsupported encoded hashes must not authenticate.
    return {
      valid: false,
      needsRehash: false,
    };
  }
}

export const passwordService = {
  hashPassword,
  verifyPassword,
};