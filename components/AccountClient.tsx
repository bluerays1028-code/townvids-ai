"use client";

import { useState } from "react";
import Link from "next/link";

export function AccountClient({ user, usage, limits }: {
  user: { email: string; name: string; role: string; plan: string; emailVerified: boolean; createdAt: string };
  usage: { today: number; month: number; total: number };
  limits: { daily: number; monthly: number };
}) {
  const [name, setName] = useState(user.name);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");

  async function saveName() {
    const res = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    setMsg(res.ok ? "Profile saved." : "Could not save.");
  }
  async function changePassword() {
    const res = await fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ current, password }) });
    const d = await res.json();
    setMsg(res.ok ? "Password changed." : d.error);
    if (res.ok) { setCurrent(""); setPassword(""); }
  }
  async function deleteAccount() {
    if (!confirm("Delete your account and all videos? This cannot be undone.")) return;
    const res = await fetch("/api/auth/delete-account", { method: "POST" });
    if (res.ok) window.location.href = "/";
    else setMsg("Could not delete the account.");
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-5">
      <h1 className="text-3xl font-black tracking-tight">Account</h1>
      <p className="mt-1 text-sm text-white/50">{user.email} · {user.role === "OWNER" ? "Owner" : "User"} · {user.plan} plan</p>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          { k: "Today", v: `${usage.today}/${user.role === "OWNER" ? "∞" : limits.daily}` },
          { k: "This month", v: `${usage.month}/${user.role === "OWNER" ? "∞" : limits.monthly}` },
          { k: "All videos", v: String(usage.total) },
        ].map((s) => (
          <div key={s.k} className="card p-4">
            <p className="text-xs uppercase tracking-wider text-white/40">{s.k}</p>
            <p className="mt-1 text-xl font-black">{s.v}</p>
          </div>
        ))}
      </div>

      {!user.emailVerified && (
        <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          Your email is not verified. Check the verify link from sign up, or ask the owner to reset it.
        </p>
      )}
      {msg && <p className="mt-4 rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-3 text-sm text-cyan-100">{msg}</p>}

      <div className="card mt-5 p-5">
        <h2 className="font-bold">Profile</h2>
        <label className="label mt-3">Display name</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={saveName} className="btn btn-primary mt-3 !py-2">Save profile</button>
      </div>

      <div className="card mt-4 p-5">
        <h2 className="font-bold">Password</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><label className="label">Current password</label><input type="password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
          <div><label className="label">New password</label><input type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        </div>
        <button onClick={changePassword} className="btn btn-primary mt-3 !py-2">Change password</button>
      </div>

      <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-bold">Plan</h2>
          <p className="text-sm text-white/50">You are on the {user.plan} plan.</p>
        </div>
        <Link href="/pricing" className="btn btn-ghost">Change plan</Link>
      </div>

      {user.role !== "OWNER" && (
        <div className="card mt-4 p-5">
          <h2 className="font-bold text-red-200">Danger zone</h2>
          <p className="mt-1 text-sm text-white/50">Deleting your account removes your videos and AFK sessions.</p>
          <button onClick={deleteAccount} className="btn btn-danger mt-3 !py-2">Delete my account</button>
        </div>
      )}
    </div>
  );
}
