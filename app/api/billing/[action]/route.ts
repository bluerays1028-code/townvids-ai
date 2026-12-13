import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getPlans } from "@/lib/plans";
import { getSecret, getSettings } from "@/lib/settings";

export const runtime = "nodejs";

async function stripe(path: string, init: RequestInit, key: string) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    ...init,
    headers: { ...(init.headers || {}), authorization: `Bearer ${key}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || "Stripe error");
  return data;
}

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  const settings = await getSettings(true);
  const key = (await getSecret("billing.stripeKey")) || process.env.STRIPE_SECRET_KEY || "";

  if (action === "checkout") {
    if (user.role === "OWNER") {
      return NextResponse.json({ error: "Your Owner account is free and unlimited. No payment is needed." }, { status: 400 });
    }
    if (!key) {
      return NextResponse.json(
        { error: "Payments are not switched on yet.", required: ["billing.stripeKey"], where: "Owner dashboard -> Billing" },
        { status: 400 }
      );
    }
    const plans = await getPlans();
    const plan = plans.find((p) => p.id === String(body.planId));
    if (!plan || plan.priceCents === 0) return NextResponse.json({ error: "Pick a paid plan." }, { status: 400 });
    const origin = new URL(req.url).origin;
    const form = new URLSearchParams({
      mode: "subscription",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": settings["billing.currency"] || "usd",
      "line_items[0][price_data][unit_amount]": String(plan.priceCents),
      "line_items[0][price_data][recurring][interval]": plan.interval === "year" ? "year" : "month",
      "line_items[0][price_data][product_data][name]": `TownVids AI — ${plan.name}`,
      "metadata[userId]": user.id,
      "metadata[planId]": plan.id,
      "subscription_data[metadata][userId]": user.id,
      "subscription_data[metadata][planId]": plan.id,
      customer_email: user.email,
      success_url: `${origin}/pricing?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?canceled=1`,
    });
    try {
      const session = await stripe("checkout/sessions", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form }, key);
      return NextResponse.json({ ok: true, url: session.url });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Stripe failed" }, { status: 400 });
    }
  }

  if (action === "confirm") {
    if (!key) return NextResponse.json({ error: "Payments are not switched on yet." }, { status: 400 });
    const sessionId = String(body.sessionId || "");
    if (!sessionId) return NextResponse.json({ error: "Missing session." }, { status: 400 });
    try {
      const session = await stripe(`checkout/sessions/${sessionId}`, { method: "GET" }, key);
      if (session.payment_status !== "paid" && session.status !== "complete") return NextResponse.json({ error: "Payment is not complete yet." }, { status: 400 });
      const planId = session.metadata?.planId;
      const userId = session.metadata?.userId;
      if (!planId || !userId || userId !== user.id) return NextResponse.json({ error: "This payment is for another account." }, { status: 400 });
      await db.user.update({ where: { id: user.id }, data: { plan: planId } });
      await db.notification.create({ data: { userId: user.id, title: "Plan upgraded", body: `You are now on the ${planId} plan.`, link: "/generate" } });
      return NextResponse.json({ ok: true, plan: planId });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Could not confirm payment" }, { status: 400 });
    }
  }

  if (action === "status") {
    return NextResponse.json({ configured: Boolean(key), provider: "stripe" });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 404 });
}
