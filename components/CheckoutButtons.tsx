"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export function CheckoutButtons({ planId, planName, paymentsOn, loggedIn, currentPlan, priceCents }: {
  planId: string; planName: string; paymentsOn: boolean; loggedIn: boolean; currentPlan?: string; priceCents: number;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const params = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const sessionId = params.get("session_id");
    if (!sessionId || !loggedIn) return;
    setMsg("Confirming your payment…");
    fetch("/api/billing/confirm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId }) })
      .then((r) => r.json())
      .then((d) => {
        setMsg(d.error || `You are on the ${d.plan} plan now.`);
        setTimeout(() => router.replace("/pricing"), 2500);
      })
      .catch(() => setMsg("Could not confirm the payment."));
  }, [params, loggedIn, router]);

  async function checkout() {
    setBusy(true);
    if (!loggedIn) {
      router.push(`/login?next=/pricing`);
      return;
    }
    const res = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ planId }) });
    const d = await res.json();
    if (d.url) window.location.href = d.url;
    else setMsg(d.error || "Payment is not available.");
    setBusy(false);
  }

  return (
    <div>
      <button onClick={checkout} disabled={busy || (loggedIn && currentPlan === planId)} className="btn btn-primary w-full">
        {loggedIn && currentPlan === planId ? "Current plan" : busy ? "Opening…" : paymentsOn ? `Upgrade to ${planName} — $${(priceCents / 100).toFixed(0)}` : `${planName} plan`}
      </button>
      {!paymentsOn && <p className="mt-1 text-center text-[0.7rem] text-white/35">Stripe key needed</p>}
      {msg && <p className="mt-2 text-center text-xs text-cyan-200">{msg}</p>}
    </div>
  );
}
