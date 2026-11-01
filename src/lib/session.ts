// Sesi login berbasis JWT di cookie httpOnly (tanpa library auth tambahan).
// File ini aman dipakai di middleware (edge) — tidak mengimpor database.
import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "huniflow_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 hari

export interface SessionPayload {
  userId: string;
  organizationId: string;
  role: "OWNER" | "STAFF";
  name: string;
}

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET minimal 32 karakter");
  return new TextEncoder().encode(s);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
};
