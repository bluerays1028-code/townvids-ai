"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Logo } from "./Logo";

type Mode = "login" | "signup" | "forgot" | "reset" | "verify" | "owner-setup";

const COPY: Record<Mode, { title: string; sub: string; action: string; endpoint: string }> = {
  login: { title: "Welcome back", sub: "Log in to your video studio.", action: "Log in", endpoint: "login" },
  signup: { title: "Create your account", sub: "Free plan. No card needed.", action: "Sign up free", endpoint: "signup" },
  forgot: { title: "Reset your password", sub: "We create a secure reset link for your account.", action: "Create reset link", endpoint: "forgot" },
  reset: { title: "Set a new password", sub: "Choose a strong password for your account.", action: "Save new password", endpoint: "reset" },
  verify: { title: "Verify your email", sub: "Confirm your email address.", action: "Verify email", endpoint: "verify" },
  "owner-setup": { title: "Owner account setup", sub: "Enter the setup token from the server, then set your private password.", action: "Create owner password", endpoint: "owner-setup" },
};

export function AuthForm({ mode }: { mode: Mode }) {
  const copy = COPY[mode];
  const params = useSearchParams();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState(params.get("token") || "");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = params.get("token");
    if (t) setToken(t);
  }, [params]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const body: Record<string, string> = { email, password, name, token };
      const res = await fetch(`/api/auth/${copy.endpoint}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Something went wrong.");
      if (d.resetLink) {
        setLink(d.resetLink);
        setInfo(d.note || "");
        return;
      }
      if (d.verifyLink) {
        setInfo(`Account created. ${d.note || ""}`);
        router.push(params.get("next") || "/generate");
        router.refresh();
        return;
      }
      const next = params.get("next") || (d.user?.role === "OWNER" ? "/admin" : "/videos");
      router.push(next);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col px-5 py-16">
      <div className="card p-6 sm:p-8">
        <div className="mb-6 flex justify-center"><Logo size={42} /></div>
        <h1 className="text-center text-2xl font-black">{copy.title}</h1>
        <p className="mt-1 text-center text-sm text-white/50">{copy.sub}</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          {mode === "signup" && (
            <div>
              <label className="label">Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" />
            </div>
          )}
          {mode !== "reset" && mode !== "owner-setup" && (
            <div>
              <label className="label">Email</label>
              <input type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            </div>
          )}
          {(mode === "login" || mode === "signup" || mode === "reset" || mode === "owner-setup") && (
            <div>
              <label className="label">Password</label>
              <input type="password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "owner-setup" ? "At least 10 characters" : "At least 8 characters"} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            </div>
          )}
          {(mode === "reset" || mode === "verify" || mode === "owner-setup") && (
            <div>
              <label className="label">{mode === "owner-setup" ? "Setup token" : "Token"}</label>
              <input className="input font-mono text-xs" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste the token" />
            </div>
          )}
          {error && <p className="rounded-lg border border-red-400/30 bg-red-500/10 p-2.5 text-sm text-red-200">{error}</p>}
          {info && <p className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 p-2.5 text-sm text-cyan-100">{info}</p>}
          {link && (
            <a href={link} className="btn btn-primary w-full">Open secure reset link</a>
          )}
          <button disabled={busy} className="btn btn-primary w-full !py-3">{busy ? "Please wait…" : copy.action}</button>
        </form>

        <div className="mt-5 space-y-2 text-center text-xs text-white/45">
          {mode === "login" && (
            <>
              <p><Link href="/forgot" className="text-cyan-300 hover:underline">Forgot your password?</Link></p>
              <p>New here? <Link href="/signup" className="text-cyan-300 hover:underline">Create a free account</Link></p>
            </>
          )}
          {mode === "signup" && <p>Already have an account? <Link href="/login" className="text-cyan-300 hover:underline">Log in</Link></p>}
          {mode === "owner-setup" && <p>The token is in <code>OWNER_SETUP_TOKEN.txt</code> on the server.</p>}
        </div>
      </div>
    </div>
  );
}
