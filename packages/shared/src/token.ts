import type { ParsedToken } from "./types";

export const DEFAULT_WINDOW_SECONDS = 10;

export interface VerifyTokenOptions {
  opensAt: number | string | Date;
  closesAt: number | string | Date;
  windowSeconds?: number;
}

function toUnixSeconds(value: number | string | Date): number {
  if (typeof value === "number") {
    return value;
  }
  if (value instanceof Date) {
    return Math.floor(value.getTime() / 1000);
  }
  return Math.floor(new Date(value).getTime() / 1000);
}

function decodeBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];

  for (let index = 0; index < padded.length; index += 4) {
    const a = alphabet.indexOf(padded[index]);
    const b = alphabet.indexOf(padded[index + 1]);
    const c = alphabet.indexOf(padded[index + 2]);
    const d = alphabet.indexOf(padded[index + 3]);

    if (a < 0 || b < 0) {
      throw new Error("Invalid base64 secret");
    }

    bytes.push((a << 2) | (b >> 4));
    if (padded[index + 2] !== "=") {
      if (c < 0) {
        throw new Error("Invalid base64 secret");
      }
      bytes.push(((b & 15) << 4) | (c >> 2));
    }
    if (padded[index + 3] !== "=") {
      if (d < 0) {
        throw new Error("Invalid base64 secret");
      }
      bytes.push(((c & 3) << 6) | d);
    }
  }

  return Uint8Array.from(bytes);
}

function encodeBase64Url(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let result = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    const block = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);

    result += alphabet[(block >>> 18) & 63];
    result += alphabet[(block >>> 12) & 63];
    if (b !== undefined) {
      result += alphabet[(block >>> 6) & 63];
    }
    if (c !== undefined) {
      result += alphabet[block & 63];
    }
  }

  return result;
}

function getCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto API is unavailable");
  }
  return globalThis.crypto;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

async function sign(sessionId: string, window: number, secret: string): Promise<Uint8Array> {
  const cryptoApi = getCrypto();
  const key = await cryptoApi.subtle.importKey(
    "raw",
    toArrayBuffer(decodeBase64(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await cryptoApi.subtle.sign(
      "HMAC",
      key,
      toArrayBuffer(new TextEncoder().encode(`${sessionId}|${window}`)),
    ),
  );
}

export async function generateToken(
  sessionId: string,
  secret: string,
  unixSeconds: number,
  windowSeconds = DEFAULT_WINDOW_SECONDS,
): Promise<string> {
  if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
    throw new Error("windowSeconds must be a positive integer");
  }
  if (!Number.isInteger(unixSeconds) || unixSeconds < 0) {
    throw new Error("unixSeconds must be a non-negative integer");
  }

  const window = Math.floor(unixSeconds / windowSeconds);
  const signature = await sign(sessionId, window, secret);
  return `${sessionId}.${window}.${encodeBase64Url(signature)}`;
}

export const generateQrToken = generateToken;

export function parseToken(token: string): ParsedToken | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !/^\d+$/.test(parts[1]) || !parts[2]) {
    return null;
  }

  const window = Number(parts[1]);
  if (!Number.isSafeInteger(window) || window < 0) {
    return null;
  }

  return {
    sessionId: parts[0],
    window,
    signature: parts[2],
  };
}

export async function verifyTokenSignature(
  token: string,
  secret: string,
): Promise<boolean> {
  const parsed = parseToken(token);
  if (!parsed) {
    return false;
  }

  try {
    const expectedSignature = await sign(parsed.sessionId, parsed.window, secret);
    const signatureBytes = decodeSignature(parsed.signature);
    return Boolean(
      signatureBytes &&
        constantTimeSignatureMatches(signatureBytes, expectedSignature),
    );
  } catch {
    return false;
  }
}

export function isTokenInsideWindow(
  token: string,
  opensAt: number | string | Date,
  closesAt: number | string | Date,
  windowSeconds = DEFAULT_WINDOW_SECONDS,
): boolean {
  const parsed = parseToken(token);
  if (!parsed || !Number.isInteger(windowSeconds) || windowSeconds <= 0) {
    return false;
  }

  const opensAtSeconds = toUnixSeconds(opensAt);
  const closesAtSeconds = toUnixSeconds(closesAt);
  if (!Number.isFinite(opensAtSeconds) || !Number.isFinite(closesAtSeconds)) {
    return false;
  }

  const windowStartSeconds = parsed.window * windowSeconds;
  return (
    windowStartSeconds >= opensAtSeconds - windowSeconds &&
    windowStartSeconds <= closesAtSeconds + windowSeconds
  );
}

function constantTimeSignatureMatches(actual: Uint8Array, expected: Uint8Array): boolean {
  if (actual.length !== expected.length) {
    return false;
  }
  let result = 0;
  for (let index = 0; index < actual.length; index += 1) {
    result |= actual[index] ^ expected[index];
  }
  return result === 0;
}

export async function verifyToken(
  token: string,
  secret: string,
  opensAt: number | string | Date | VerifyTokenOptions,
  closesAt?: number | string | Date,
  windowSeconds = DEFAULT_WINDOW_SECONDS,
): Promise<boolean> {
  const parsed = parseToken(token);
  if (!parsed) {
    return false;
  }

  let windowOptions: VerifyTokenOptions;
  if (typeof opensAt === "object" && !(opensAt instanceof Date) && "opensAt" in opensAt) {
    windowOptions = opensAt;
  } else {
    if (closesAt === undefined) {
      return false;
    }
    windowOptions = {
      opensAt,
      closesAt,
      windowSeconds,
    };
  }

  const resolvedWindowSeconds = windowOptions.windowSeconds ?? DEFAULT_WINDOW_SECONDS;
  if (!Number.isInteger(resolvedWindowSeconds) || resolvedWindowSeconds <= 0) {
    return false;
  }

  let expectedSignature: Uint8Array;
  try {
    expectedSignature = await sign(parsed.sessionId, parsed.window, secret);
  } catch {
    return false;
  }

  const signatureBytes = decodeSignature(parsed.signature);
  if (!signatureBytes || !constantTimeSignatureMatches(signatureBytes, expectedSignature)) {
    return false;
  }

  const opensAtSeconds = toUnixSeconds(windowOptions.opensAt);
  const closesAtSeconds = toUnixSeconds(windowOptions.closesAt);
  if (!Number.isFinite(opensAtSeconds) || !Number.isFinite(closesAtSeconds)) {
    return false;
  }

  const grace = resolvedWindowSeconds;
  const windowStartSeconds = parsed.window * resolvedWindowSeconds;
  return (
    windowStartSeconds >= opensAtSeconds - grace &&
    windowStartSeconds <= closesAtSeconds + grace
  );
}

function decodeSignature(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];

  for (let index = 0; index < padded.length; index += 4) {
    const a = alphabet.indexOf(padded[index]);
    const b = alphabet.indexOf(padded[index + 1]);
    const c = alphabet.indexOf(padded[index + 2]);
    const d = alphabet.indexOf(padded[index + 3]);
    if (a < 0 || b < 0) {
      return null;
    }

    bytes.push((a << 2) | (b >> 4));
    if (padded[index + 2] !== "=") {
      if (c < 0) {
        return null;
      }
      bytes.push(((b & 15) << 4) | (c >> 2));
    }
    if (padded[index + 3] !== "=") {
      if (d < 0) {
        return null;
      }
      bytes.push(((c & 3) << 6) | d);
    }
  }

  return Uint8Array.from(bytes);
}
