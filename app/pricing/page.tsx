import { getPlans } from "@/lib/plans";
import { getSessionUser } from "@/lib/auth";
import { getSecret } from "@/lib/settings";
import { CheckoutButtons } from "@/components/CheckoutButtons";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const [plans, user, stripeKey] = await Promise.all([getPlans(), getSessionUser(), getSecret("billing.stripeKey")]);
  const paymentsOn = Boolean(stripeKey || process.env.STRIPE_SECRET_KEY);
  const owner = user?.role === "OWNER";

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-5">
      <div className="text-center">
        <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Pricing</h1>
        <p className="mx-auto mt-3 max-w-2xl text-white/60">Every plan has a daily and a monthly limit. Your generation costs stay predictable.</p>
      </div>

      {owner && (
        <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-center text-sm text-emerald-100">
          <p className="font-bold">Your Owner account is free and unlimited.</p>
          <p className="mt-1 text-emerald-100/80">You have no daily or monthly limits, no card and no charge. Every plan below is already included for you.</p>
        </div>
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {plans.filter((p) => p.active).map((p) => (
          <div key={p.id} className={`card relative p-6 ${p.id === "PRO" ? "border-violet-400/40 glow" : ""}`}>
            {p.id === "PRO" && <span className="absolute -top-2.5 left-6 chip !bg-violet-500 !text-white">Most popular</span>}
            <h2 className="text-xl font-black">{p.name}</h2>
            <p className="mt-3 text-4xl font-black">
              ${(p.priceCents / 100).toFixed(0)}<span className="text-sm font-medium text-white/40">/{p.interval}</span>
            </p>
            <p className="mt-1 text-xs text-white/45">{p.dailyVideos} videos/day · {p.monthlyVideos}/month · up to {p.maxDuration}s</p>
            <ul className="mt-5 space-y-2 text-sm text-white/70">
              {p.features.map((f) => <li key={f} className="flex gap-2"><span className="text-emerald-400">✓</span> {f}</li>)}
              <li className="flex gap-2"><span className={p.afkAllowed ? "text-emerald-400" : "text-white/25"}>✓</span> AFK cloud generator</li>
              <li className="flex gap-2"><span className={p.socialAllowed ? "text-emerald-400" : "text-white/25"}>✓</span> Social auto publishing</li>
            </ul>
            <div className="mt-6">
              {owner ? (
                <span className="btn btn-ghost w-full cursor-default border-emerald-400/30 text-emerald-200">Included · no charge</span>
              ) : p.priceCents === 0 ? (
                <Link href={user ? "/generate" : "/signup"} className="btn btn-ghost w-full">Start free</Link>
              ) : (
                <CheckoutButtons planId={p.id} planName={p.name} paymentsOn={paymentsOn} loggedIn={Boolean(user)} currentPlan={user?.plan} priceCents={p.priceCents} />
              )}
            </div>
          </div>
        ))}
      </div>

      {!paymentsOn && !owner && (
        <div className="card mx-auto mt-8 max-w-3xl p-5 text-sm text-white/60">
          <p className="font-bold text-white/85">Payments are not switched on yet</p>
          <p className="mt-1">The owner must add a Stripe secret key in the owner dashboard to accept payments. Until then, plans can still be changed by the owner for each user.</p>
        </div>
      )}

      <div className="mx-auto mt-10 max-w-3xl space-y-3">
        {[
          { q: "What counts as one video?", a: "One full render: story, voices, subtitles, music and the final MP4. Regenerating counts as a new video." },
          { q: "Can I change plan later?", a: "Yes. Your owner can change plans, or you can upgrade with Stripe when payments are configured." },
          { q: "Why are there limits?", a: "Video rendering uses paid compute. Daily and monthly limits keep the platform affordable and stop abuse." },
        ].map((f) => (
          <details key={f.q} className="card p-4">
            <summary className="cursor-pointer text-sm font-semibold">{f.q}</summary>
            <p className="mt-2 text-sm text-white/55">{f.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
