import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getPlan } from "@/lib/plans";
import { usageSummary } from "@/lib/limits";
import { Generator } from "@/components/Generator";

export const dynamic = "force-dynamic";

export default async function GeneratePage() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <h1 className="text-3xl font-black">Log in to make your video</h1>
        <p className="mt-3 text-white/60">Your videos, prompts and AFK sessions are saved to your account.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/signup" className="btn btn-primary">Create free account</Link>
          <Link href="/login" className="btn btn-ghost">Log in</Link>
        </div>
      </div>
    );
  }
  const [plan, usage] = await Promise.all([getPlan(user.plan), usageSummary(user.id)]);
  return (
    <Generator
      plan={{ id: plan.id, name: plan.name, dailyVideos: plan.dailyVideos, monthlyVideos: plan.monthlyVideos, maxDuration: plan.maxDuration, afkAllowed: plan.afkAllowed }}
      usage={usage}
      owner={user.role === "OWNER"}
    />
  );
}
