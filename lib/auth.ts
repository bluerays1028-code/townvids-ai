import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { db } from "./db";
import { cached } from "./cache";

const COOKIE = "tv_session";
const secret = () => new TextEncoder().encode(process.env.APP_SECRET || "dev-secret-change-me");

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  plan: string;
};

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}
export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}
export function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export async function createSession(userId: string) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const uid = payload.uid as string;
    if (!uid) return null;
    // Short cache: one page load calls getSessionUser in the layout and the
    // page, so this avoids repeated user lookups on every navigation.
    const user = await cached(`user:${uid}`, 5000, () => db.user.findUnique({ where: { id: uid } }));
    if (!user || user.banned) return null;
    if (user.suspendedUntil && user.suspendedUntil > new Date()) return null;
    return { id: user.id, email: user.email, name: user.name, role: user.role, plan: user.plan };
  } catch {
    return null;
  }
}

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "You must log in.");
  return user;
}

export async function requireOwner() {
  const user = await requireUser();
  if (user.role !== "OWNER") throw new HttpError(403, "Owner access only.");
  return user;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonError(e: unknown) {
  if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
  const message = e instanceof Error ? e.message : "Unexpected error";
  return { status: 500, body: { error: message } };
}
