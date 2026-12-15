import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getPlan } from "@/lib/plans";
import { getSettings } from "@/lib/settings";
import { AfkClient } from "@/components/AfkClient";

export const dynamic = "force-dynamic";

export default async function AfkPage() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <h1 className="text-3xl font-black">AFK Video Generator</h1>
        <p className="mt-3 text-white/60">Log in to start a cloud AFK session that keeps generating while you are offline.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/signup" className="btn btn-primary">Sign up free</Link>
          <Link href="/login" className="btn btn-ghost">Log in</Link>
        </div>
      </div>
    );
  }
  const [plan, settings] = await Promise.all([getPlan(user.plan), getSettings()]);
  return (
    <AfkClient
      allowed={plan.afkAllowed || user.role === "OWNER"}
      planName={plan.name}
      maxDuration={user.role === "OWNER" ? 300 : plan.maxDuration}
      enabled={settings["afk.enabled"] !== "false"}
      maxVideos={user.role === "OWNER" ? 500 : parseInt(settings["afk.maxVideosPerCampaign"] || "12", 10)}
      minInterval={parseInt(settings["afk.minIntervalMinutes"] || "5", 10)}
      dailyDefault={parseInt(settings["afk.dailyLimitDefault"] || "6", 10)}
      unlimited={user.role === "OWNER"}
    />
  );
}
