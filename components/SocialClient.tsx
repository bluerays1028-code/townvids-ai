"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Youtube, Music2, Instagram, Link2, Unlink, Upload, CalendarClock, ExternalLink, AlertTriangle, CheckCircle2 } from "lucide-react";

type Platform = {
  platform: string; label: string; needs: string[]; docs: string; configured: boolean;
  connected: boolean; accountName: string | null; connectedAt: string | null; expiresAt: string | null;
  status: string | null; needsReconnect: boolean;
};
type Video = { id: string; title: string; thumbPath: string | null; aspectRatio: string; filePath: string | null };
type History = { id: string; platform: string; status: string; title: string; remoteUrl: string | null; error: string | null; createdAt: string; video: { title: string; thumbPath: string | null } };

const ICONS: Record<string, typeof Youtube> = { YOUTUBE: Youtube, TIKTOK: Music2, INSTAGRAM: Instagram };

export function SocialClient({ allowed, planName }: { allowed: boolean; planName: string }) {
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [targets, setTargets] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState("#roblox #storytime #townstory");
  const [schedule, setSchedule] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/social");
    if (!res.ok) return;
    const d = await res.json();
    setPlatforms(d.platforms);
    setVideos(d.videos);
    setHistory(d.history);
    if (!selected && d.videos[0]) setSelected(d.videos[0].id);
  }, [selected]);

  useEffect(() => {
    load();
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("connected");
    const err = params.get("error");
    if (connected) setMsg(`${connected} connected.`);
    if (params.get("warn") === "no_refresh_token") {
      setMsg("Connected, but no refresh token was returned. Connect again and allow offline access, or uploads will stop after one hour.");
    }
    if (err) setMsg(decodeURIComponent(err));
  }, [load]);

  useEffect(() => {
    const v = videos.find((x) => x.id === selected);
    if (v) {
      setTitle(v.title.slice(0, 95));
      if (!description) setDescription(v.title);
    }
  }, [selected, videos, description]);

  async function disconnect(platform: string) {
    await fetch("/api/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "disconnect", platform }) });
    load();
  }

  async function publish() {
    if (!selected) return setMsg("Pick a video first.");
    if (!targets.length) return setMsg("Pick at least one platform.");
    setBusy(true);
    setMsg("Uploading…");
    const res = await fetch("/api/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ videoId: selected, platforms: targets, title, description, hashtags, scheduledFor: schedule || null }),
    });
    const d = await res.json();
    if (!res.ok) setMsg(d.error);
    else setMsg(d.scheduled ? "Upload scheduled." : d.results.map((r: { platform: string; status: string; error?: string; url?: string }) => `${r.platform}: ${r.status}${r.error ? ` — ${r.error}` : ""}${r.url ? ` (${r.url})` : ""}`).join(" · "));
    await load();
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-5 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Social Media</h1>
          <p className="mt-1 text-sm text-white/55">Connect accounts with official OAuth, then upload your videos as Shorts, TikToks and Reels.</p>
        </div>
        <span className="chip">{planName} plan</span>
      </div>

      {msg && <p className="mt-4 rounded-xl border border-violet-400/30 bg-violet-500/10 p-3 text-sm">{msg}</p>}
      {!allowed && (
        <div className="card mt-5 p-5">
          <p className="font-bold">Social publishing is a Pro feature</p>
          <p className="mt-1 text-sm text-white/60">Upgrade to turn on direct uploads and scheduled publishing.</p>
          <Link href="/pricing" className="btn btn-primary mt-3 !py-2">See plans</Link>
        </div>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {platforms.map((p) => {
          const Icon = ICONS[p.platform] ?? Link2;
          return (
            <div key={p.platform} className="card p-5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <Icon size={20} />
                  <h2 className="font-bold">{p.label}</h2>
                </div>
                <span className={`chip !text-[0.65rem] ${p.connected ? "!border-emerald-400/40 !bg-emerald-500/15 !text-emerald-200" : p.needsReconnect ? "!border-amber-400/40 !bg-amber-500/15 !text-amber-200" : ""}`}>
                  {p.connected ? "Connected" : p.needsReconnect ? "Reconnect needed" : "Not connected"}
                </span>
              </div>
              {p.connected ? (
                <>
                  <p className="mt-2 text-sm text-white/70">{p.accountName}</p>
                  <p className="text-xs text-white/35">since {p.connectedAt ? new Date(p.connectedAt).toLocaleDateString() : "—"}</p>
                  <button onClick={() => disconnect(p.platform)} className="btn btn-danger mt-3 !py-1.5 !text-xs"><Unlink size={13} /> Disconnect</button>
                </>
              ) : p.needsReconnect && p.configured ? (
                <>
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-200">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" /> Session expired — please reconnect your account.
                  </p>
                  {p.accountName && <p className="mt-1 truncate text-xs text-white/35">Last account: {p.accountName}</p>}
                  <div className="mt-3 flex gap-2">
                    <a href={`/api/social/${p.platform.toLowerCase()}`} className="btn btn-primary !py-1.5 !text-xs"><Link2 size={13} /> Reconnect</a>
                    <button onClick={() => disconnect(p.platform)} className="btn btn-ghost !py-1.5 !text-xs"><Unlink size={13} /> Remove</button>
                  </div>
                </>
              ) : p.configured ? (
                <a href={`/api/social/${p.platform.toLowerCase()}`} className="btn btn-primary mt-3 w-full !py-2 !text-sm"><Link2 size={14} /> Connect {p.label.split(" ")[0]}</a>
              ) : (
                <>
                  <p className="mt-2 text-xs text-white/50">App credentials are not set. The owner must add them first.</p>
                  <a href={p.docs} target="_blank" rel="noreferrer" className="btn btn-ghost mt-3 w-full !py-2 !text-xs"><ExternalLink size={13} /> Platform docs</a>
                </>
              )}
              <details className="mt-3 text-xs text-white/45">
                <summary className="cursor-pointer font-semibold text-white/60">Activation checklist</summary>
                <ul className="mt-2 space-y-1">
                  {p.needs.map((n) => <li key={n}>• {n}</li>)}
                </ul>
              </details>
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><Upload size={17} /> Upload a video</h2>
          {videos.length === 0 ? (
            <p className="mt-3 text-sm text-white/50">No finished videos yet. <Link href="/generate" className="text-cyan-300">Generate one</Link>.</p>
          ) : (
            <>
              <label className="label mt-4">Video</label>
              <select className="select" value={selected} onChange={(e) => setSelected(e.target.value)}>
                {videos.map((v) => <option key={v.id} value={v.id}>{v.title} ({v.aspectRatio})</option>)}
              </select>
              <label className="label mt-3">Platforms</label>
              <div className="flex flex-wrap gap-2">
                {platforms.map((p) => (
                  <button
                    key={p.platform}
                    onClick={() => setTargets((t) => (t.includes(p.platform) ? t.filter((x) => x !== p.platform) : [...t, p.platform]))}
                    className={`chip ${targets.includes(p.platform) ? "chip-active" : ""}`}
                    title={p.connected ? "" : "Connect this account first"}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <label className="label mt-3">Title</label>
              <input className="input" value={title} maxLength={95} onChange={(e) => setTitle(e.target.value)} />
              <label className="label mt-3">Description</label>
              <textarea className="textarea min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} />
              <label className="label mt-3">Hashtags</label>
              <input className="input" value={hashtags} onChange={(e) => setHashtags(e.target.value)} />
              <label className="label mt-3 flex items-center gap-1.5"><CalendarClock size={13} /> Schedule (optional)</label>
              <input type="datetime-local" className="input" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
              <button onClick={publish} disabled={busy || !allowed} className="btn btn-primary mt-4 w-full !py-3">{busy ? "Uploading…" : "Publish now"}</button>
            </>
          )}
        </div>

        <div className="card p-5">
          <h2 className="font-bold">Publishing history</h2>
          {history.length === 0 && <p className="mt-3 text-sm text-white/50">No uploads yet.</p>}
          <div className="mt-3 space-y-2">
            {history.map((h) => (
              <div key={h.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md bg-black/40">
                  {h.video.thumbPath && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={h.video.thumbPath} alt="" className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{h.title}</p>
                  <p className="truncate text-xs text-white/40">{h.platform} · {new Date(h.createdAt).toLocaleString()}</p>
                  {h.error && <p className="truncate text-xs text-red-300">{h.error}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <span className={`chip !px-1.5 !py-0.5 !text-[0.6rem] ${h.status === "PUBLISHED" ? "!border-emerald-400/40 !text-emerald-200" : h.status === "FAILED" ? "!border-red-400/40 !text-red-200" : ""}`}>
                    {h.status === "PUBLISHED" ? <CheckCircle2 size={10} /> : h.status === "FAILED" ? <AlertTriangle size={10} /> : null} {h.status}
                  </span>
                  {h.remoteUrl && <a href={h.remoteUrl} target="_blank" rel="noreferrer" className="mt-1 block text-[0.65rem] text-cyan-300 hover:underline">Open post</a>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
