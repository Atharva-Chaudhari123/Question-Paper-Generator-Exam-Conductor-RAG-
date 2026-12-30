import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "qpg_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days
export const STUDENT_SESSION_COOKIE_NAME = "qpg_student_session";
export const STUDENT_SESSION_MAX_AGE_SECONDS = 60 * 60 * 16; // 16 hours

interface SessionPayload {
  teacherId: string;
  iat: number;
  exp: number;
}

export interface StudentSessionPayload {
  attemptId: string;
  examId: string;
  accessTokenHash: string;
  iat: number;
  exp: number;
}

function getAuthSecret(): string {
  const configured =
    process.env.AUTH_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (configured) {
    return configured;
  }

  // Derive a stable deployment secret from DATABASE_URL when AUTH_SECRET isn't explicitly set.
  const seed =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    "qpg-local-development-fallback-secret";
  return crypto.createHash("sha256").update(`qpg-auth-v1:${seed}`).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;

  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function createSessionToken(teacherId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    teacherId,
    iat: now,
    exp: now + SESSION_MAX_AGE_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined | null
): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as SessionPayload;

    if (
      !parsed ||
      typeof parsed.teacherId !== "string" ||
      !parsed.teacherId ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function buildSessionCookieOptions(
  req?: NextRequest,
  maxAge = SESSION_MAX_AGE_SECONDS
) {
  const forwardedProto = req?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isHttps =
    forwardedProto === "https" || req?.nextUrl.protocol === "https:";

  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: Boolean(isHttps),
    maxAge,
  };
}

export function createStudentSessionToken(params: {
  attemptId: string;
  examId: string;
  accessToken: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: StudentSessionPayload = {
    attemptId: params.attemptId,
    examId: params.examId,
    accessTokenHash: hashResetToken(params.accessToken),
    iat: now,
    exp: now + STUDENT_SESSION_MAX_AGE_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`student:${encodedPayload}`)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifyStudentSessionToken(
  token: string | undefined | null,
  expectedAccessToken?: string
): StudentSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`student:${encodedPayload}`)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as StudentSessionPayload;

    if (
      !parsed ||
      typeof parsed.attemptId !== "string" ||
      !parsed.attemptId ||
      typeof parsed.examId !== "string" ||
      !parsed.examId ||
      typeof parsed.accessTokenHash !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (expectedAccessToken) {
      const expectedHash = hashResetToken(expectedAccessToken);
      if (parsed.accessTokenHash !== expectedHash) {
        return null;
      }
    }

    const now = Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function buildStudentSessionCookieOptions(
  req?: NextRequest,
  maxAge = STUDENT_SESSION_MAX_AGE_SECONDS
) {
  const forwardedProto = req?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isHttps =
    forwardedProto === "https" || req?.nextUrl.protocol === "https:";

  return {
    name: STUDENT_SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: Boolean(isHttps),
    maxAge,
  };
}
