import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getPlan } from "@/lib/plans";
import { SocialClient } from "@/components/SocialClient";

export const dynamic = "force-dynamic";

export default async function SocialPage() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <h1 className="text-3xl font-black">Publish your town videos</h1>
        <p className="mt-3 text-white/60">Log in to connect YouTube, TikTok and Instagram.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="btn btn-primary">Log in</Link>
          <Link href="/signup" className="btn btn-ghost">Sign up free</Link>
        </div>
      </div>
    );
  }
  const plan = await getPlan(user.plan);
  return <SocialClient allowed={plan.socialAllowed || user.role === "OWNER"} planName={plan.name} />;
}
