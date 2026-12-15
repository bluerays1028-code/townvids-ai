"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Pause, Play, Square, Trash2, Zap, Info, Film } from "lucide-react";
import { DURATIONS, ENVIRONMENTS, PLATFORMS, STYLES, durationLabel } from "@/lib/presets";

type Campaign = {
  id: string; name: string; status: string; style: string; environment: string; theme: string;
  targetPlatform: string; videosRequested: number; videosDone: number; intervalMin: number; dailyLimit: number;
  autoPublish: boolean; aspectRatio: string; durationSec: number; nextRunAt: string; lastRunAt: string | null;
  videos: { id: string; title: string; status: string; progress: number; thumbPath: string | null; createdAt: string }[];
};

export function AfkClient({ allowed, planName, maxDuration, enabled, maxVideos, minInterval, dailyDefault, unlimited = false }: {
  allowed: boolean; planName: string; maxDuration: number; enabled: boolean; maxVideos: number; minInterval: number; dailyDefault: number; unlimited?: boolean;
}) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [form, setForm] = useState({
    name: "Overnight session",
    theme: "",
    style: "drama",
    environment: "brookhaven",
    targetPlatform: "YOUTUBE",
    videosRequested: 4,
    intervalMin: 30,
    dailyLimit: dailyDefault,
    autoPublish: false,
    aspectRatio: "9:16",
    durationSec: Math.min(30, maxDuration),
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/afk");
    if (res.ok) {
      const d = await res.json();
      setCampaigns(d.campaigns);
      setCounts(d.counts);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load]);

  async function start() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/afk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    const d = await res.json();
    if (!res.ok) setError(d.error || "Could not start the session.");
    await load();
    setBusy(false);
  }

  async function act(id: string, action: string) {
    await fetch(`/api/afk/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this AFK session? Finished videos stay in your library.")) return;
    await fetch(`/api/afk/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-5 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight sm:text-4xl"><Bot size={30} /> AFK Video Generator</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/55">
            A cloud session that writes, renders and saves videos on a schedule. It runs on our worker, so it keeps going when your browser, phone or computer is off.
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <span className="chip">{unlimited ? "Owner · free & unlimited" : `${planName} plan`}</span>
          <span className="chip">{counts.COMPLETED ?? 0} AFK videos ready</span>
        </div>
      </div>

      {!enabled && <p className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-200">The owner has switched the AFK generator off for now.</p>}

      {!allowed ? (
        <div className="card mt-6 p-6">
          <h2 className="text-lg font-bold">AFK is a Pro feature</h2>
          <p className="mt-2 text-sm text-white/60">Upgrade to Pro or Premium to run cloud sessions that generate videos while you are offline.</p>
          <Link href="/pricing" className="btn btn-primary mt-4">See plans</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="card p-5">
            <h2 className="flex items-center gap-2 font-bold"><Zap size={17} className="text-cyan-300" /> New AFK session</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label">Session name</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Story direction (optional)</label>
                <textarea className="textarea" placeholder="Rich vs poor stories in a suburb. Always end with a twist." value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} />
              </div>
              <div>
                <label className="label">Style</label>
                <select className="select" value={form.style} onChange={(e) => setForm({ ...form, style: e.target.value })}>
                  {STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Town</label>
                <select className="select" value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })}>
                  {ENVIRONMENTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">How many videos</label>
                <input type="number" min={1} max={maxVideos} className="input" value={form.videosRequested} onChange={(e) => setForm({ ...form, videosRequested: parseInt(e.target.value, 10) || 1 })} />
              </div>
              <div>
                <label className="label">Minutes between videos</label>
                <input type="number" min={minInterval} className="input" value={form.intervalMin} onChange={(e) => setForm({ ...form, intervalMin: parseInt(e.target.value, 10) || minInterval })} />
              </div>
              <div>
                <label className="label">Daily limit (safety cap)</label>
                <input type="number" min={1} max={unlimited ? 500 : 40} className="input" value={form.dailyLimit} onChange={(e) => setForm({ ...form, dailyLimit: parseInt(e.target.value, 10) || 1 })} />
              </div>
              <div>
                <label className="label">Length</label>
                <select className="select" value={form.durationSec} onChange={(e) => setForm({ ...form, durationSec: parseInt(e.target.value, 10) })}>
                  {DURATIONS.filter((d) => d <= maxDuration).map((d) => <option key={d} value={d}>{durationLabel(d)}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Target platform</label>
                <select className="select" value={form.targetPlatform} onChange={(e) => setForm({ ...form, targetPlatform: e.target.value })}>
                  {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-white/70">
                <input type="checkbox" checked={form.autoPublish} onChange={(e) => setForm({ ...form, autoPublish: e.target.checked })} />
                Auto publish when ready
              </label>
            </div>
            {error && <p className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 p-2.5 text-sm text-red-200">{error}</p>}
            <button onClick={start} disabled={busy || !enabled} className="btn btn-primary mt-4 w-full !py-3"><Play size={16} /> Start AFK Generator</button>
            <p className="mt-2 flex items-start gap-1.5 text-xs text-white/40"><Info size={13} className="mt-0.5 shrink-0" /> Videos are saved to your library. Auto publish needs a connected account.</p>
          </div>

          <div className="space-y-3">
            {campaigns.length === 0 && (
              <div className="card p-6 text-center text-sm text-white/50">
                <Bot size={26} className="mx-auto text-white/20" />
                <p className="mt-2">No AFK session yet. Start one and go to sleep.</p>
              </div>
            )}
            {campaigns.map((c) => (
              <div key={c.id} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{c.name}</p>
                    <p className="text-xs text-white/45">
                      {STYLES.find((s) => s.id === c.style)?.label} · {ENVIRONMENTS.find((e) => e.id === c.environment)?.label} · {c.durationSec}s · {c.targetPlatform}
                    </p>
                  </div>
                  <span className={`chip !text-[0.65rem] ${c.status === "ACTIVE" ? "!border-emerald-400/40 !bg-emerald-500/15 !text-emerald-200" : ""}`}>
                    {c.status === "ACTIVE" && <span className="live-dot" />} {c.status}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-white/50">
                    <span>{c.videosDone}/{c.videosRequested} videos</span>
                    <span>{c.status === "ACTIVE" ? `next in ${Math.max(0, Math.round((new Date(c.nextRunAt).getTime() - Date.now()) / 60000))} min` : c.status}</span>
                  </div>
                  <div className="progress-track mt-1 h-1.5"><div className="progress-fill" style={{ width: `${Math.min(100, (c.videosDone / Math.max(1, c.videosRequested)) * 100)}%` }} /></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.status === "ACTIVE" ? (
                    <button onClick={() => act(c.id, "pause")} className="btn btn-ghost !px-2.5 !py-1.5 !text-xs"><Pause size={13} /> Pause</button>
                  ) : c.status !== "COMPLETED" ? (
                    <button onClick={() => act(c.id, "resume")} className="btn btn-ghost !px-2.5 !py-1.5 !text-xs"><Play size={13} /> Resume</button>
                  ) : null}
                  <button onClick={() => act(c.id, "stop")} className="btn btn-ghost !px-2.5 !py-1.5 !text-xs"><Square size={13} /> Stop</button>
                  <button onClick={() => remove(c.id)} className="btn btn-danger !px-2.5 !py-1.5 !text-xs"><Trash2 size={13} /></button>
                </div>
                {c.videos.length > 0 && (
                  <div className="mt-3 flex gap-2 overflow-x-auto">
                    {c.videos.map((v) => (
                      <Link key={v.id} href="/videos" className="w-16 shrink-0">
                        <div className="aspect-[9/14] overflow-hidden rounded-lg border border-white/10 bg-black/40">
                          {v.thumbPath ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={v.thumbPath} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <div className="grid h-full place-items-center text-[0.6rem] text-white/40"><Film size={14} />{v.progress}%</div>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div className="card p-4 text-xs leading-relaxed text-white/50">
              <p className="font-bold text-white/70">How the cloud part works</p>
              <p className="mt-1">The worker checks the queue every few seconds. When a session is due it writes a new story, queues the render, saves the MP4 to your library, and publishes it if you turned that on. Nothing depends on your browser staying open.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
