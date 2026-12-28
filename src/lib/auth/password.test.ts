import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("hashes with a random salt and verifies", async () => {
    const first = await hashPassword("aster-demo");
    const second = await hashPassword("aster-demo");
    expect(first).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword("aster-demo", first)).toBe(true);
    expect(await verifyPassword("aster-demo", second)).toBe(true);
  });

  it("rejects wrong passwords and malformed hashes", async () => {
    const stored = await hashPassword("correct horse");
    expect(await verifyPassword("wrong horse", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
    expect(await verifyPassword("anything", "scrypt$zz$zz")).toBe(false);
    expect(await verifyPassword("anything", "bcrypt$aa$bb")).toBe(false);
  });
});
