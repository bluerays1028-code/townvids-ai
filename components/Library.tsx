"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Play, Download, Trash2, RefreshCw, Pencil, Share2, X, Film, Clock, XCircle } from "lucide-react";
import { STYLES, ENVIRONMENTS } from "@/lib/presets";

type Publish = { id: string; platform: string; status: string; remoteUrl?: string | null; error?: string | null };
type Video = {
  id: string; title: string; prompt: string; style: string; environment: string; status: string;
  progress: number; stage: string; durationSec: number; aspectRatio: string; filePath: string | null;
  thumbPath: string | null; subtitlePath: string | null; error: string | null; source: string;
  createdAt: string; publishes: Publish[];
};

const TABS = ["ALL", "COMPLETED", "PROCESSING", "FAILED", "PUBLISHED"];

export function Library() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [tab, setTab] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Video | null>(null);
  const [editing, setEditing] = useState<Video | null>(null);
  const [editPrompt, setEditPrompt] = useState("");
  const [msg, setMsg] = useState("");
  const [usage, setUsage] = useState<{ today: number; month: number; total: number } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/videos");
    if (res.ok) {
      const d = await res.json();
      setVideos(d.videos);
      setUsage(d.usage);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const shown = videos.filter((v) => {
    if (tab === "ALL") return true;
    if (tab === "PUBLISHED") return v.publishes.some((p) => p.status === "PUBLISHED");
    if (tab === "PROCESSING") return ["QUEUED", "PROCESSING"].includes(v.status);
    return v.status === tab;
  });

  async function remove(v: Video) {
    if (!confirm(`Delete "${v.title}"? This cannot be undone.`)) return;
    await fetch(`/api/videos/${v.id}`, { method: "DELETE" });
    setVideos((list) => list.filter((x) => x.id !== v.id));
  }

  async function regenerate(v: Video) {
    const res = await fetch(`/api/videos/${v.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "regenerate", prompt: v.prompt }) });
    const d = await res.json();
    setMsg(res.ok ? "Regeneration started." : d.error);
    setTimeout(() => setMsg(""), 4000);
    load();
  }

  async function cancelJob(v: Video) {
    const res = await fetch(`/api/videos/${v.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "cancel" }) });
    const d = await res.json();
    setMsg(res.ok ? "Job cancelled." : d.error);
    setTimeout(() => setMsg(""), 4000);
    load();
  }

  async function saveEdit() {
    if (!editing) return;
    await fetch(`/api/videos/${editing.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: editPrompt, title: editing.title }) });
    setEditing(null);
    load();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-5 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">My Videos</h1>
          <p className="mt-1 text-sm text-white/55">Every finished MP4, saved to your account.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="chip">{usage ? `${usage.total} ${usage.total === 1 ? "video" : "videos"}` : "…"}</span>
          <span className="chip">{usage ? `${usage.month} this month` : ""}</span>
          <Link href="/generate" className="btn btn-primary !py-2 !text-sm">Create Video</Link>
        </div>
      </div>

      <div className="scroll-x mt-6 flex gap-1 border-b border-white/10 pb-2">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`tab ${tab === t ? "tab-active" : ""}`}>
            {t === "ALL" ? "All Videos" : t.charAt(0) + t.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {msg && <p className="mt-4 rounded-xl border border-violet-400/30 bg-violet-500/10 p-3 text-sm">{msg}</p>}

      {loading ? (
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="card h-64 animate-pulse bg-white/5" />)}
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-16 text-center">
          <Film size={36} className="mx-auto text-white/20" />
          <p className="mt-3 text-white/50">No videos here yet.</p>
          <Link href="/generate" className="btn btn-primary mt-4">Make your first video</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((v) => (
            <div key={v.id} className="card overflow-hidden">
              <button onClick={() => v.status === "COMPLETED" && setOpen(v)} className="relative block max-h-[380px] w-full overflow-hidden bg-black/50" style={{ aspectRatio: v.aspectRatio.replace(":", "/") }}>
                {v.thumbPath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.thumbPath} alt={v.title} className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full place-items-center text-white/25">{v.status === "PROCESSING" || v.status === "QUEUED" ? <Clock size={22} /> : <Film size={22} />}</div>
                )}
                {v.status === "COMPLETED" && (
                  <span className="absolute inset-0 grid place-items-center bg-black/25 opacity-0 transition hover:opacity-100">
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-black"><Play size={20} /></span>
                  </span>
                )}
                {["QUEUED", "PROCESSING"].includes(v.status) && (
                  <div className="absolute inset-x-0 bottom-0 bg-black/70 p-2">
                    <div className="progress-track h-1.5"><div className="progress-fill" style={{ width: `${Math.max(4, v.progress)}%` }} /></div>
                    <p className="mt-1 truncate text-[0.65rem] text-white/70">{v.stage} · {v.progress}%</p>
                  </div>
                )}
                {v.status === "FAILED" && <span className="absolute left-2 top-2 chip !border-red-400/40 !bg-red-500/20 !text-red-200">Failed</span>}
                {v.status === "CANCELLED" && <span className="absolute left-2 top-2 chip !border-amber-400/40 !bg-amber-500/20 !text-amber-200">Cancelled</span>}
                {v.source === "AFK" && <span className="absolute right-2 top-2 chip !text-[0.6rem]">AFK</span>}
              </button>
              <div className="p-3">
                <h3 className="truncate text-sm font-bold">{v.title}</h3>
                <p className="mt-0.5 text-xs text-white/40">
                  {new Date(v.createdAt).toLocaleDateString()} · {v.durationSec}s · {STYLES.find((s) => s.id === v.style)?.label} · {ENVIRONMENTS.find((e) => e.id === v.environment)?.label}
                </p>
                {v.publishes.length > 0 && (
                  <p className="mt-1 flex flex-wrap gap-1">
                    {v.publishes.map((p) => (
                      <span key={p.id} className={`chip !px-1.5 !py-0.5 !text-[0.6rem] ${p.status === "PUBLISHED" ? "!border-emerald-400/30 !text-emerald-200" : ""}`}>{p.platform}</span>
                    ))}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1">
                  {v.filePath && <a href={v.filePath} download className="btn btn-ghost !px-2.5 !py-1.5 !text-xs"><Download size={13} /> MP4</a>}
                  {v.status === "COMPLETED" && <Link href="/social" className="btn btn-ghost !px-2.5 !py-1.5 !text-xs"><Share2 size={13} /> Publish</Link>}
                  <button onClick={() => { setEditing(v); setEditPrompt(v.prompt); }} className="btn btn-ghost !px-2.5 !py-1.5 !text-xs"><Pencil size={13} /></button>
                  {["QUEUED", "PROCESSING"].includes(v.status) && (
                    <button onClick={() => cancelJob(v)} className="btn btn-danger !px-2.5 !py-1.5 !text-xs" title="Cancel / Reset Job"><XCircle size={13} /> Cancel</button>
                  )}
                  <button onClick={() => regenerate(v)} className="btn btn-ghost !px-2.5 !py-1.5 !text-xs" title="Regenerate"><RefreshCw size={13} /></button>
                  <button onClick={() => remove(v)} className="btn btn-danger !px-2.5 !py-1.5 !text-xs"><Trash2 size={13} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <p className="truncate font-bold">{open.title}</p>
              <button onClick={() => setOpen(null)} className="rounded-full bg-white/10 p-1.5"><X size={16} /></button>
            </div>
            <video src={open.filePath!} controls autoPlay playsInline className="w-full rounded-2xl bg-black" />
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={open.filePath!} download className="btn btn-primary !py-2 !text-sm"><Download size={15} /> Download</a>
              {open.subtitlePath && <a href={open.subtitlePath} download className="btn btn-ghost !py-2 !text-sm">SRT</a>}
              <button onClick={() => { setOpen(null); regenerate(open); }} className="btn btn-ghost !py-2 !text-sm"><RefreshCw size={14} /> Regenerate</button>
              {open.status === "CANCELLED" && <span className="chip !text-[0.65rem]">Cancelled</span>}
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-4" onClick={() => setEditing(null)}>
          <div className="card w-full max-w-lg p-5" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold">Edit prompt</h3>
            <p className="mt-1 text-xs text-white/45">Change the idea and regenerate to get a new version.</p>
            <input className="input mt-3" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <textarea className="textarea mt-2 min-h-[110px]" value={editPrompt} onChange={(e) => setEditPrompt(e.target.value)} />
            <div className="mt-3 flex gap-2">
              <button onClick={saveEdit} className="btn btn-primary !py-2">Save</button>
              <button onClick={() => { setEditing(null); regenerate({ ...editing, prompt: editPrompt }); }} className="btn btn-ghost !py-2">Save and regenerate</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
