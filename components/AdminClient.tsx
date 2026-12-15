"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Users, Video, Settings2, KeyRound, ScrollText, LayoutDashboard, Shield, Plus, Trash2, RefreshCw, Save, Zap, Copy, Check, XCircle } from "lucide-react";

type Stats = {
  users: number; todayUsers: number; videos: number; todayVideos: number; completed: number; failed: number;
  processing: number; publishes: number; costCents: number; traffic: number; mrrCents: number; queue: number;
  afkActive: number; subs: Record<string, number>;
};
type U = {
  id: string; email: string; name: string | null; role: string; plan: string; banned: boolean;
  suspendedUntil: string | null; emailVerified: boolean; createdAt: string; lastLoginAt: string | null;
  videos: number; dailyLimitOverride: number | null; monthlyLimitOverride: number | null;
};
type V = { id: string; title: string; status: string; progress: number; error: string | null; createdAt: string; user: { email: string } };
type Plan = { id: string; name: string; priceCents: number; dailyVideos: number; monthlyVideos: number; maxDuration: number; afkAllowed: boolean; socialAllowed: boolean; aiModels: string; features: string[]; active: boolean; interval: string };
type Log = { id: string; level: string; message: string; meta: string; createdAt: string };

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "Users", icon: Users },
  { id: "videos", label: "Videos", icon: Video },
  { id: "plans", label: "Plans", icon: Shield },
  { id: "settings", label: "Site content", icon: Settings2 },
  { id: "keys", label: "API keys", icon: KeyRound },
  { id: "logs", label: "Logs", icon: ScrollText },
];

const GROUPS: { prefix: string; title: string; hint: string }[] = [
  { prefix: "site.", title: "Branding", hint: "Name, colours, logo. Applied live with no rebuild." },
  { prefix: "home.", title: "Home page", hint: "Headline, subheadline, buttons, sections on or off." },
  { prefix: "features.", title: "Feature switches", hint: "Turn parts of the site on or off." },
  { prefix: "gen.", title: "Generation", hint: "Engine, model, cost per video, worker concurrency." },
  { prefix: "afk.", title: "AFK generator", hint: "Limits for cloud sessions." },
  { prefix: "social.", title: "Social integrations", hint: "Client IDs and secrets for YouTube, TikTok, Instagram." },
  { prefix: "billing.", title: "Billing", hint: "Stripe keys and currency." },
  { prefix: "seo.", title: "SEO", hint: "Title, description, keywords." },
  { prefix: "admin.", title: "Notes", hint: "Private notes." },
];

const SECRETS = ["gen.falKey", "gen.openaiKey", "social.youtubeClientSecret", "social.tiktokClientSecret", "social.instagramClientSecret", "billing.stripeKey", "billing.stripeWebhookSecret"];

const SOCIAL_APPS: { platform: string; label: string; idKey: string; idEnv: string; secretKey: string; secretEnv: string; callback: string }[] = [
  { platform: "YouTube Shorts", label: "YouTube Shorts", idKey: "social.youtubeClientId", idEnv: "YOUTUBE_CLIENT_ID", secretKey: "social.youtubeClientSecret", secretEnv: "YOUTUBE_CLIENT_SECRET", callback: "/api/social/youtube/callback" },
  { platform: "TikTok", label: "TikTok", idKey: "social.tiktokClientKey", idEnv: "TIKTOK_CLIENT_KEY", secretKey: "social.tiktokClientSecret", secretEnv: "TIKTOK_CLIENT_SECRET", callback: "/api/social/tiktok/callback" },
  { platform: "Instagram Reels", label: "Instagram Reels", idKey: "social.instagramClientId", idEnv: "INSTAGRAM_CLIENT_ID", secretKey: "social.instagramClientSecret", secretEnv: "INSTAGRAM_CLIENT_SECRET", callback: "/api/social/instagram/callback" },
];

export function AdminClient({ email }: { email: string }) {
  const [tab, setTab] = useState("overview");
  const [stats, setStats] = useState<Stats | null>(null);
  const [traffic, setTraffic] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Log[]>([]);
  const [users, setUsers] = useState<U[]>([]);
  const [videos, setVideos] = useState<V[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [hasSecret, setHasSecret] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState<Record<string, string>>({});
  const [logs, setLogs] = useState<Log[]>([]);
  const [msg, setMsg] = useState("");
  const [newUser, setNewUser] = useState({ email: "", plan: "FREE", password: "" });
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(async (section: string) => {
    const res = await fetch(`/api/admin?section=${section}`);
    if (!res.ok) return;
    const d = await res.json();
    if (section === "overview") { setStats(d.stats); setTraffic(d.traffic); setErrors(d.recentErrors); }
    if (section === "users") setUsers(d.users);
    if (section === "videos") setVideos(d.videos);
    if (section === "plans") setPlans(d.plans);
    if (section === "settings") { setSettings(d.settings); setHasSecret(d.hasSecret); }
    if (section === "logs") setLogs(d.logs);
  }, []);

  useEffect(() => { load(tab === "keys" ? "settings" : tab); }, [tab, load]);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  function copy(text: string) {
    navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(""), 1500);
  }
  useEffect(() => {
    const t = setInterval(() => load("overview"), 15000);
    return () => clearInterval(t);
  }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json();
    if (!res.ok) setMsg(d.error || "Action failed.");
    else setMsg("Saved.");
    setTimeout(() => setMsg(""), 3500);
    return d;
  }

  async function saveSettings() {
    const payload: Record<string, string> = {};
    for (const [k, v] of Object.entries(dirty)) if (v !== "" || !hasSecret[k]) payload[k] = v;
    if (!Object.keys(payload).length) { setMsg("Nothing changed."); return; }
    await post({ action: "save-settings", settings: payload });
    setDirty({});
    await load("settings");
  }

  const grouped = useMemo(() => {
    const out: Record<string, [string, string][]> = {};
    for (const [k, v] of Object.entries(settings)) {
      const g = GROUPS.find((x) => k.startsWith(x.prefix))?.prefix ?? "site.";
      out[g] = out[g] || [];
      out[g].push([k, v]);
    }
    return out;
  }, [settings]);

  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const maxTraffic = Math.max(1, ...days.map((d) => traffic[d] ?? 0));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight"><Shield size={26} className="text-fuchsia-300" /> Owner dashboard</h1>
          <p className="mt-1 text-sm text-white/50">{email} · full control of the platform</p>
        </div>
        <button onClick={() => post({ action: "test-generation" })} className="btn btn-ghost !py-2 !text-sm"><Zap size={14} /> Run test video</button>
      </div>

      {msg && <p className="mt-3 rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-2.5 text-sm text-cyan-100">{msg}</p>}

      <div className="scroll-x mt-5 flex gap-1 border-b border-white/10 pb-2">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`tab flex items-center gap-1.5 ${tab === t.id ? "tab-active" : ""}`}>
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { k: "Users", v: stats?.users ?? "—", s: `+${stats?.todayUsers ?? 0} today` },
              { k: "Videos", v: stats?.videos ?? "—", s: `${stats?.completed ?? 0} completed · ${stats?.failed ?? 0} failed` },
              { k: "Queue", v: stats?.queue ?? "—", s: `${stats?.processing ?? 0} rendering · ${stats?.afkActive ?? 0} AFK active` },
              { k: "AI cost", v: `$${(((stats?.costCents ?? 0) / 100)).toFixed(2)}`, s: `${stats?.publishes ?? 0} uploads published` },
              { k: "MRR (from plans)", v: `$${(((stats?.mrrCents ?? 0) / 100)).toFixed(0)}`, s: Object.entries(stats?.subs ?? {}).map(([k, v]) => `${k}:${v}`).join(" · ") },
              { k: "Page views", v: stats?.traffic ?? "—", s: "all time" },
              { k: "Today videos", v: stats?.todayVideos ?? "—", s: "created today" },
              { k: "Errors (recent)", v: errors.length, s: "see Logs tab" },
            ].map((c) => (
              <div key={c.k} className="card p-4">
                <p className="text-xs uppercase tracking-wider text-white/40">{c.k}</p>
                <p className="mt-1 text-2xl font-black">{c.v}</p>
                <p className="text-[0.68rem] text-white/35">{c.s}</p>
              </div>
            ))}
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-bold">Traffic · last 7 days</h2>
            <div className="mt-4 flex h-32 items-end gap-2">
              {days.map((d) => (
                <div key={d} className="flex-1 text-center">
                  <div className="mx-auto w-full rounded-t-md bg-gradient-to-t from-violet-600 to-cyan-400" style={{ height: `${((traffic[d] ?? 0) / maxTraffic) * 100}%`, minHeight: 3 }} />
                  <p className="mt-1 text-[0.6rem] text-white/35">{d.slice(5)}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-bold">Recent errors</h2>
            {errors.length === 0 && <p className="mt-2 text-sm text-white/40">No errors. Good.</p>}
            <div className="mt-2 space-y-2">
              {errors.map((e) => (
                <div key={e.id} className="rounded-lg border border-white/10 bg-black/30 p-2.5 text-xs">
                  <p className="text-red-300">{e.message}</p>
                  <p className="mt-1 whitespace-pre-wrap break-all font-mono text-[0.65rem] text-white/40">{e.meta}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="mt-6 space-y-4">
          <div className="card flex flex-wrap items-end gap-2 p-4">
            <div className="min-w-[180px] flex-1"><label className="label">New user email</label><input className="input" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} /></div>
            <div><label className="label">Plan</label>
              <select className="select" value={newUser.plan} onChange={(e) => setNewUser({ ...newUser, plan: e.target.value })}>
                {["FREE", "PRO", "PREMIUM"].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div><label className="label">Password (optional)</label><input className="input" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} /></div>
            <button onClick={async () => { const d = await post({ action: "user-create", ...newUser }); if (d.tempPassword) setMsg(`User created. Temporary password: ${d.tempPassword}`); setNewUser({ email: "", plan: "FREE", password: "" }); load("users"); }} className="btn btn-primary !py-2"><Plus size={14} /> Add user</button>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-white/35">
                <tr className="border-b border-white/10">
                  <th className="p-3">User</th><th className="p-3">Plan</th><th className="p-3">Videos</th><th className="p-3">Limits (day/month)</th><th className="p-3">Status</th><th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-white/5">
                    <td className="p-3">
                      <p className="font-semibold">{u.email}</p>
                      <p className="text-xs text-white/35">{u.role} · joined {new Date(u.createdAt).toLocaleDateString()} {u.emailVerified ? "" : "· unverified"}</p>
                    </td>
                    <td className="p-3">
                      <select className="select !py-1 !text-xs" value={u.plan} onChange={(e) => post({ action: "user-update", userId: u.id, plan: e.target.value }).then(() => load("users"))}>
                        {["FREE", "PRO", "PREMIUM"].map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </td>
                    <td className="p-3">{u.videos}</td>
                    <td className="p-3">
                      <div className="flex gap-1">
                        <input className="input !w-16 !py-1 !text-xs" placeholder="auto" defaultValue={u.dailyLimitOverride ?? ""} onBlur={(e) => post({ action: "user-update", userId: u.id, dailyLimitOverride: e.target.value === "" ? null : e.target.value })} />
                        <input className="input !w-16 !py-1 !text-xs" placeholder="auto" defaultValue={u.monthlyLimitOverride ?? ""} onBlur={(e) => post({ action: "user-update", userId: u.id, monthlyLimitOverride: e.target.value === "" ? null : e.target.value })} />
                      </div>
                    </td>
                    <td className="p-3">
                      <span className={`chip !text-[0.6rem] ${u.banned ? "!border-red-400/40 !text-red-200" : "!border-emerald-400/30 !text-emerald-200"}`}>{u.banned ? "Banned" : "Active"}</span>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <button onClick={() => post({ action: "user-update", userId: u.id, banned: !u.banned }).then(() => load("users"))} className="btn btn-ghost !px-2 !py-1 !text-[0.65rem]">{u.banned ? "Unban" : "Ban"}</button>
                        <button onClick={() => post({ action: "user-update", userId: u.id, suspendedUntil: new Date(Date.now() + 7 * 86400000).toISOString() }).then(() => load("users"))} className="btn btn-ghost !px-2 !py-1 !text-[0.65rem]">Suspend 7d</button>
                        <button onClick={async () => { const d = await post({ action: "user-update", userId: u.id, resetPassword: true }); if (d.resetLink) setMsg(`Reset link: ${location.origin}${d.resetLink}`); }} className="btn btn-ghost !px-2 !py-1 !text-[0.65rem]">Reset pw</button>
                        <button onClick={() => { if (confirm(`Delete ${u.email}?`)) post({ action: "user-delete", userId: u.id }).then(() => load("users")); }} className="btn btn-danger !px-2 !py-1 !text-[0.65rem]"><Trash2 size={12} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "videos" && (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-white/35"><tr className="border-b border-white/10"><th className="p-3">Title</th><th className="p-3">User</th><th className="p-3">Status</th><th className="p-3">Created</th><th className="p-3">Actions</th></tr></thead>
            <tbody>
              {videos.map((v) => (
                <tr key={v.id} className="border-b border-white/5">
                  <td className="max-w-[280px] truncate p-3">{v.title}<p className="truncate text-xs text-white/30">{v.error}</p></td>
                  <td className="p-3 text-xs text-white/50">{v.user?.email}</td>
                  <td className="p-3"><span className="chip !text-[0.6rem]">{v.status} {v.status === "PROCESSING" ? `${v.progress}%` : ""}</span></td>
                  <td className="p-3 text-xs text-white/40">{new Date(v.createdAt).toLocaleString()}</td>
                  <td className="p-3">
                    <div className="flex gap-1">
                      {["QUEUED", "PROCESSING"].includes(v.status) ? (
                        <button onClick={() => post({ action: "video-cancel", videoId: v.id }).then(() => load("videos"))} className="btn btn-danger !px-2 !py-1 !text-[0.65rem]" title="Cancel / Reset Job"><XCircle size={12} /></button>
                      ) : (
                        <button onClick={() => post({ action: "video-retry", videoId: v.id }).then(() => load("videos"))} className="btn btn-ghost !px-2 !py-1 !text-[0.65rem]" title="Retry"><RefreshCw size={12} /></button>
                      )}
                      <button onClick={() => { if (confirm("Delete this video?")) post({ action: "video-delete", videoId: v.id }).then(() => load("videos")); }} className="btn btn-danger !px-2 !py-1 !text-[0.65rem]"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "plans" && (
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          {plans.map((p, idx) => (
            <div key={p.id} className="card p-4">
              <p className="font-black">{p.name} <span className="text-xs font-normal text-white/35">{p.id}</span></p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div><label className="label">Price (cents)</label><input className="input !py-1.5" type="number" value={p.priceCents} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, priceCents: parseInt(e.target.value, 10) || 0 } : x))} /></div>
                <div><label className="label">Interval</label>
                  <select className="select !py-1.5" value={p.interval} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, interval: e.target.value } : x))}>
                    <option value="month">month</option><option value="year">year</option>
                  </select>
                </div>
                <div><label className="label">Daily videos</label><input className="input !py-1.5" type="number" value={p.dailyVideos} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, dailyVideos: parseInt(e.target.value, 10) || 1 } : x))} /></div>
                <div><label className="label">Monthly videos</label><input className="input !py-1.5" type="number" value={p.monthlyVideos} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, monthlyVideos: parseInt(e.target.value, 10) || 1 } : x))} /></div>
                <div><label className="label">Max duration</label><input className="input !py-1.5" type="number" value={p.maxDuration} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, maxDuration: parseInt(e.target.value, 10) || 15 } : x))} /></div>
                <div><label className="label">Models</label><input className="input !py-1.5" value={p.aiModels} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, aiModels: e.target.value } : x))} /></div>
              </div>
              <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={p.afkAllowed} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, afkAllowed: e.target.checked } : x))} /> AFK allowed</label>
              <label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={p.socialAllowed} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, socialAllowed: e.target.checked } : x))} /> Social allowed</label>
              <label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={p.active} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, active: e.target.checked } : x))} /> Visible on pricing</label>
              <label className="label mt-2">Features (one per line)</label>
              <textarea className="textarea !text-xs" rows={4} value={p.features.join("\n")} onChange={(e) => setPlans(plans.map((x, i) => i === idx ? { ...x, features: e.target.value.split("\n") } : x))} />
              <button onClick={() => post({ action: "plan-save", plan: p }).then(() => load("plans"))} className="btn btn-primary mt-2 w-full !py-2 !text-xs"><Save size={13} /> Save plan</button>
            </div>
          ))}
        </div>
      )}

      {(tab === "settings" || tab === "keys") && (
        <div className="mt-6 space-y-4">
          <div className="card flex flex-wrap items-center justify-between gap-2 p-4">
            <p className="text-sm text-white/60">Changes save to the database and show on the live site right away.</p>
            <button onClick={saveSettings} className="btn btn-primary !py-2"><Save size={14} /> Save changes</button>
          </div>

          <div className="card p-5">
            <h2 className="font-bold">Social apps · Client ID and Client Secret</h2>
            <p className="text-xs text-white/40">
              Put these exact redirect URIs in each developer app. Then type the Client ID and Client Secret below and press Save changes. Secrets are encrypted and never shown again.
            </p>
            <div className="mt-4 space-y-4">
              {SOCIAL_APPS.map((app) => {
                const uri = `${origin}${app.callback}`;
                const idSet = Boolean(settings[app.idKey]);
                const secretSet = Boolean(hasSecret[app.secretKey]);
                return (
                  <div key={app.platform} className="rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{app.label}</p>
                      <span className="text-[0.65rem] text-white/40">
                        Client ID: {idSet ? "set" : "not set"} · Client Secret: {secretSet ? "set" : "not set"}
                      </span>
                    </div>
                    <label className="label mt-2">Redirect URI (callback URL)</label>
                    <div className="flex gap-2">
                      <input className="input !text-xs" readOnly value={uri} onFocus={(e) => e.target.select()} />
                      <button onClick={() => copy(uri)} className="btn btn-ghost shrink-0 !px-3 !py-1.5 !text-xs">
                        {copied === uri ? <Check size={13} /> : <Copy size={13} />} {copied === uri ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="mt-2 text-[0.65rem] text-white/35">
                      Env names if you prefer Railway variables: <code>{app.idEnv}</code> and <code>{app.secretEnv}</code>.
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
          {GROUPS.filter((g) => (tab === "keys" ? ["gen.", "social.", "billing."].includes(g.prefix) : true)).map((g) => (
            <div key={g.prefix} className="card p-5">
              <h2 className="font-bold">{g.title}</h2>
              <p className="text-xs text-white/40">{g.hint}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {(grouped[g.prefix] ?? []).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => {
                  const secretKey = SECRETS.includes(k);
                  const isLong = v.length > 80 || k.includes("Title") || k.includes("Subtitle") || k.includes("description") || k.includes("Note") || k.includes("logline");
                  const isBool = v === "true" || v === "false";
                  return (
                    <div key={k} className={isLong ? "sm:col-span-2" : ""}>
                      <label className="label">{k.replace(/^[a-z]+\./, "").replace(/([A-Z])/g, " $1")}</label>
                      {isBool ? (
                        <label className="flex items-center gap-2 text-sm text-white/70">
                          <input type="checkbox" checked={(dirty[k] ?? v) === "true"} onChange={(e) => setDirty({ ...dirty, [k]: e.target.checked ? "true" : "false" })} />
                          {k.includes("show") || k.includes("enabled") || k.includes("features") || k.includes("Allowed") ? "On" : "True"}
                        </label>
                      ) : isLong ? (
                        <textarea className="textarea !text-xs" rows={3} value={dirty[k] ?? v} onChange={(e) => setDirty({ ...dirty, [k]: e.target.value })} />
                      ) : secretKey ? (
                        <input className="input !text-xs" type="password" placeholder={hasSecret[k] ? "•••••• set — type to replace" : "Not set"} value={dirty[k] ?? ""} onChange={(e) => setDirty({ ...dirty, [k]: e.target.value })} />
                      ) : (
                        <input className="input" value={dirty[k] ?? v} onChange={(e) => setDirty({ ...dirty, [k]: e.target.value })} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "logs" && (
        <div className="mt-6 space-y-3">
          <div className="flex justify-between"><p className="text-sm text-white/50">{logs.length} entries</p><button onClick={() => post({ action: "log-clear" }).then(() => load("logs"))} className="btn btn-danger !py-1.5 !text-xs">Clear logs</button></div>
          {logs.map((l) => (
            <div key={l.id} className="card p-3 text-xs">
              <p className="text-red-300">{l.message}</p>
              <p className="mt-1 break-all font-mono text-[0.65rem] text-white/30">{l.meta}</p>
              <p className="mt-1 text-white/25">{new Date(l.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
