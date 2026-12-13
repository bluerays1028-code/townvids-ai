import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { checkPassword, createSession, destroySession, getSessionUser, hashPassword, randomToken, requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { rateLimit } from "@/lib/ratelimit";

export const runtime = "nodejs";

const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e);

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  const ip = req.headers.get("x-forwarded-for") || "local";
  let body: Record<string, string> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const settings = await getSettings();

  try {
    if (action === "signup") {
      if (settings["features.signups"] === "false") return NextResponse.json({ error: "Sign ups are paused." }, { status: 403 });
      if (!rateLimit(`signup:${ip}`, 8, 600000).ok) return NextResponse.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
      const email = (body.email || "").trim().toLowerCase();
      const password = body.password || "";
      if (!emailOk(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
      if (password.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) return NextResponse.json({ error: "That email already has an account." }, { status: 409 });
      const verifyToken = randomToken(16);
      const user = await db.user.create({
        data: { email, name: (body.name || "").slice(0, 60) || null, passwordHash: await hashPassword(password), verifyToken, plan: "FREE" },
      });
      await createSession(user.id);
      return NextResponse.json({
        ok: true,
        user: { id: user.id, email: user.email, role: user.role, plan: user.plan },
        verifyLink: `/verify?token=${verifyToken}`,
        note: "Email sending is not configured. Use the verify link to confirm your address.",
      });
    }

    if (action === "login") {
      if (!rateLimit(`login:${ip}`, 15, 300000).ok) return NextResponse.json({ error: "Too many login attempts." }, { status: 429 });
      const email = (body.email || "").trim().toLowerCase();
      const user = await db.user.findUnique({ where: { email } });
      if (!user || !user.passwordHash) return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
      if (!(await checkPassword(body.password || "", user.passwordHash))) return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
      if (user.banned) return NextResponse.json({ error: "This account is banned." }, { status: 403 });
      if (user.suspendedUntil && user.suspendedUntil > new Date()) return NextResponse.json({ error: `Suspended until ${user.suspendedUntil.toLocaleString()}.` }, { status: 403 });
      await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await createSession(user.id);
      return NextResponse.json({ ok: true, user: { id: user.id, email: user.email, role: user.role, plan: user.plan } });
    }

    if (action === "logout") {
      await destroySession();
      return NextResponse.json({ ok: true });
    }

    if (action === "forgot") {
      const email = (body.email || "").trim().toLowerCase();
      const user = await db.user.findUnique({ where: { email } });
      const token = randomToken(20);
      if (user) {
        await db.user.update({ where: { id: user.id }, data: { resetToken: token, resetExpires: new Date(Date.now() + 3600000) } });
      }
      return NextResponse.json({
        ok: true,
        resetLink: user ? `/reset?token=${token}` : null,
        note: user
          ? "Email sending is not configured. Use this secure link now — it expires in 1 hour."
          : "If that email exists, a reset link was created.",
      });
    }

    if (action === "reset") {
      const token = body.token || "";
      const password = body.password || "";
      if (password.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
      const user = await db.user.findFirst({ where: { resetToken: token, resetExpires: { gt: new Date() } } });
      if (!user) return NextResponse.json({ error: "This reset link is invalid or expired." }, { status: 400 });
      await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), resetToken: null, resetExpires: null } });
      await createSession(user.id);
      return NextResponse.json({ ok: true });
    }

    if (action === "verify") {
      const user = await db.user.findFirst({ where: { verifyToken: body.token || "" } });
      if (!user) return NextResponse.json({ error: "This verify link is invalid." }, { status: 400 });
      await db.user.update({ where: { id: user.id }, data: { emailVerified: true, verifyToken: null } });
      return NextResponse.json({ ok: true });
    }

    if (action === "owner-setup") {
      if (!rateLimit(`owner:${ip}`, 8, 600000).ok) return NextResponse.json({ error: "Too many attempts." }, { status: 429 });
      const ownerEmail = (process.env.OWNER_EMAIL || "bluerays1028@gmail.com").toLowerCase();
      const owner = await db.user.findUnique({ where: { email: ownerEmail } });
      if (!owner) return NextResponse.json({ error: "Owner account is not created. Run npm run setup." }, { status: 400 });
      const token = body.token || "";
      if (!owner.setupToken || token !== owner.setupToken) return NextResponse.json({ error: "That setup token is not valid." }, { status: 403 });
      const password = body.password || "";
      if (password.length < 10) return NextResponse.json({ error: "Owner password must be at least 10 characters." }, { status: 400 });
      await db.user.update({ where: { id: owner.id }, data: { passwordHash: await hashPassword(password), setupToken: null, role: "OWNER", plan: "PREMIUM", emailVerified: true } });
      await createSession(owner.id);
      return NextResponse.json({ ok: true, user: { id: owner.id, email: owner.email, role: "OWNER" } });
    }

    if (action === "password") {
      const user = await requireUser();
      const row = await db.user.findUnique({ where: { id: user.id } });
      if (!row?.passwordHash) return NextResponse.json({ error: "Use the reset link to set a password." }, { status: 400 });
      if (!(await checkPassword(body.current || "", row.passwordHash))) return NextResponse.json({ error: "Current password is wrong." }, { status: 400 });
      if ((body.password || "").length < 8) return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
      await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.password) } });
      return NextResponse.json({ ok: true });
    }

    if (action === "delete-account") {
      const user = await requireUser();
      if (user.role === "OWNER") return NextResponse.json({ error: "The owner account cannot be deleted here." }, { status: 400 });
      await db.user.delete({ where: { id: user.id } });
      await destroySession();
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 404 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(_: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (action === "me") {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ user: null });
    const full = await db.user.findUnique({ where: { id: user.id }, select: { emailVerified: true, createdAt: true, name: true } });
    return NextResponse.json({ user: { ...user, emailVerified: full?.emailVerified, createdAt: full?.createdAt, name: full?.name } });
  }
  if (action === "owner-status") {
    const ownerEmail = (process.env.OWNER_EMAIL || "bluerays1028@gmail.com").toLowerCase();
    const owner = await db.user.findUnique({ where: { email: ownerEmail } });
    return NextResponse.json({ exists: Boolean(owner), needsSetup: Boolean(owner && !owner.passwordHash) });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 404 });
}
