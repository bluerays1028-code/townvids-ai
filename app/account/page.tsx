import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPlan } from "@/lib/plans";
import { usageSummary } from "@/lib/limits";
import { AccountClient } from "@/components/AccountClient";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) return <div className="mx-auto max-w-md px-5 py-24 text-center"><h1 className="text-2xl font-black">Log in to manage your account</h1><Link href="/login" className="btn btn-primary mt-5">Log in</Link></div>;
  const full = await db.user.findUnique({ where: { id: user.id } });
  const [plan, usage] = await Promise.all([getPlan(user.plan), usageSummary(user.id)]);
  return (
    <AccountClient
      user={{ email: user.email, name: user.name || "", role: user.role, plan: plan.name, emailVerified: full?.emailVerified ?? false, createdAt: full?.createdAt?.toISOString() || "" }}
      usage={usage}
      limits={{ daily: full?.dailyLimitOverride ?? plan.dailyVideos, monthly: full?.monthlyLimitOverride ?? plan.monthlyVideos }}
    />
  );
}
