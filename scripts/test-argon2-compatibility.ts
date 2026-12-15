
import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { argon2id, } from "hash-wasm";
import {
  hashPassword,
  verifyPassword,
} from "../src/common/security/password.js";

const password = "Temporary-Test-Password-2026";

async function main() {
  console.log("Test 1: Native Argon2 hash → hash-wasm verification");

  const nativeHash = await argon2.hash(password);

  const nativeHashVerified = await verifyPassword(
    nativeHash,
    password,
  );

  console.log("Result:", nativeHashVerified);

  console.log("\nTest 2: hash-wasm hash → native Argon2 verification");

  const wasmHash = await argon2id({
    password,
    salt: randomBytes(16),
    parallelism: 4,
    iterations: 3,
    memorySize: 65536,
    hashLength: 32,
    outputType: "encoded",
  });

  const wasmHashVerified = await argon2.verify(
    wasmHash,
    password,
  );

  console.log("Result:", wasmHashVerified);

  console.log("\nTest 3: Incorrect password rejection");

  const incorrectPasswordVerified = await verifyPassword(
    nativeHash,
    "Wrong-Password",
  );

  console.log("Result:", incorrectPasswordVerified);

  console.log("\nTest 4: Shared hashPassword utility");

  const newHash = await hashPassword(password);

  const newHashVerified = await verifyPassword(
    newHash,
    password,
  );

  console.log("Result:", newHashVerified);

  if (
    !nativeHashVerified ||
    !wasmHashVerified ||
    incorrectPasswordVerified ||
    !newHashVerified
  ) {
    throw new Error("Argon2 compatibility test failed.");
  }

  console.log("\nAll compatibility tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
