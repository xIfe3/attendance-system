import { describe, expect, it } from "vitest";
import {
  generateToken,
  isTokenInsideWindow,
  parseToken,
  verifyToken,
  verifyTokenSignature,
} from "./token";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const SECRET = "c2VjcmV0LWtleS1mb3ItdGVzdGluZw";
const OPENS_AT = 1_700_000_000;
const CLOSES_AT = OPENS_AT + 60 * 30;

describe("QR token", () => {
  it("generates and verifies a valid token", async () => {
    const token = await generateToken(SESSION_ID, SECRET, OPENS_AT + 5, 10);

    expect(parseToken(token)?.sessionId).toBe(SESSION_ID);
    await expect(
      verifyToken(token, SECRET, OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(true);
  });

  it("rejects a tampered signature", async () => {
    const token = await generateToken(SESSION_ID, SECRET, OPENS_AT + 5, 10);
    const tampered = `${token.slice(0, -1)}A`;

    await expect(
      verifyToken(tampered, SECRET, OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(false);
  });

  it("rejects a token signed with the wrong secret", async () => {
    const token = await generateToken(SESSION_ID, SECRET, OPENS_AT + 5, 10);

    await expect(
      verifyToken(token, "d3Jvbmctc2VjcmV0", OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(false);
  });

  it("accepts a window one grace period outside the session start", async () => {
    const graceWindowTime = OPENS_AT - 10;
    const token = await generateToken(SESSION_ID, SECRET, graceWindowTime, 10);

    await expect(
      verifyToken(token, SECRET, OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(true);
  });

  it("accepts a window one grace period outside the session close", async () => {
    const graceWindowTime = CLOSES_AT + 10;
    const token = await generateToken(SESSION_ID, SECRET, graceWindowTime, 10);

    await expect(
      verifyToken(token, SECRET, OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(true);
  });

  it("rejects a token far outside the allowed session window", async () => {
    const token = await generateToken(SESSION_ID, SECRET, OPENS_AT - 60 * 60, 10);

    await expect(
      verifyToken(token, SECRET, OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(false);
  });

  it("rejects malformed tokens", async () => {
    await expect(
      verifyToken("not-a-token", SECRET, OPENS_AT, CLOSES_AT, 10),
    ).resolves.toBe(false);
  });

  it("separates signature verification from session-window validation", async () => {
    const validWindowToken = await generateToken(
      SESSION_ID,
      SECRET,
      OPENS_AT + 5,
      10,
    );
    await expect(verifyTokenSignature(validWindowToken, SECRET)).resolves.toBe(true);
    expect(isTokenInsideWindow(validWindowToken, OPENS_AT, CLOSES_AT, 10)).toBe(true);

    const expiredToken = await generateToken(
      SESSION_ID,
      SECRET,
      OPENS_AT - 60 * 60,
      10,
    );
    await expect(verifyTokenSignature(expiredToken, SECRET)).resolves.toBe(true);
    expect(isTokenInsideWindow(expiredToken, OPENS_AT, CLOSES_AT, 10)).toBe(false);
  });
});
