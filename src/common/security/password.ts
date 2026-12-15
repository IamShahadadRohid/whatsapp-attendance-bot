
import { randomBytes } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";

const ARGON2_OPTIONS = {
  parallelism: 4,
  iterations: 3,
  memorySize: 65536,
  hashLength: 32,
} as const;

/**
 * Generates a standard Argon2id password hash.
 */
export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
    ...ARGON2_OPTIONS,
    outputType: "encoded",
  });
}

/**
 * Verifies a password against an existing Argon2id hash.
 */
export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argon2Verify({
      password,
      hash: passwordHash,
    });
  } catch {
    return false;
  }
}
