"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, Wand2, Download, Play, RefreshCw, CheckCircle2, AlertTriangle, Clock, Share2, Bookmark, XCircle } from "lucide-react";
import { ASPECTS, CHARACTER_OPTIONS, DURATIONS, ENVIRONMENTS, ROLES, STYLES, VOICES, defaultRole, durationLabel } from "@/lib/presets";

type PlanProp = { id: string; name: string; dailyVideos: number; monthlyVideos: number; maxDuration: number; afkAllowed: boolean };
type Usage = { today: number; month: number; total: number };
type Video = {
  id: string; title: string; status: string; progress: number; stage: string; error?: string | null;
  filePath?: string | null; thumbPath?: string | null; subtitlePath?: string | null; prompt: string;
  durationSec: number; aspectRatio: string;
};

const EXAMPLES = [
  "Mia and I grew up on the same street. In high school she found the rich kids and stopped waiting for me. Now I sit on the curb in the rain and watch them walk away.",
  "We promised to leave this town together. She left first, with a new group and a new name. I still walk past our old bench every night.",
  "He was my best friend until he told everyone my secret at lunch. The whole town laughed. I never told him how much it hurt.",
  "Every day I wait at the same bus stop for a friend who moved on. The streetlights come on. I keep looking back.",
];

export function Generator({ plan, usage, owner }: { plan: PlanProp; usage: Usage; owner: boolean }) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("inthistown");
  const [environment, setEnvironment] = useState("brookhaven");
  const [characters, setCharacters] = useState<string[]>(["cody", "mia"]);
  const [roles, setRoles] = useState<Record<string, string>>({ cody: "CHILDHOOD_CASUAL", mia: "POPULAR_RICH" });
  const [hookCaptions, setHookCaptions] = useState(true);
  const maxDuration = owner ? 300 : plan.maxDuration;
  const [duration, setDuration] = useState(Math.min(30, maxDuration));
  const [aspect, setAspect] = useState("9:16");
  const [voice, setVoice] = useState("narrator");
  const [engine, setEngine] = useState("builtin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [video, setVideo] = useState<Video | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [ideas, setIdeas] = useState<{ format: string; idea: string; prompt: string }[] | null>(null);
  const [saved, setSaved] = useState<{ id: string; text: string }[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef<number>(0);

  useEffect(() => {
    fetch("/api/prompts").then((r) => (r.ok ? r.json() : { prompts: [] })).then((d) => setSaved(d.prompts ?? [])).catch(() => {});
  }, []);

  async function savePrompt() {
    if (prompt.trim().length < 8) return setError("Write a longer prompt before saving.");
    const res = await fetch("/api/prompts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: prompt, style }) });
    if (res.ok) {
      const d = await res.json();
      setSaved((s) => [d.prompt, ...s]);
    }
  }

  async function removePrompt(id: string) {
    await fetch(`/api/prompts?id=${id}`, { method: "DELETE" });
    setSaved((s) => s.filter((x) => x.id !== id));
  }

  useEffect(() => {
    const saved = localStorage.getItem("tv_last_video");
    if (saved) {
      fetch(`/api/videos/${saved}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.video && ["QUEUED", "PROCESSING"].includes(d.video.status)) {
            setVideo(d.video);
            setBusy(true);
            startedAt.current = Date.now();
          } else if (d?.video?.status === "COMPLETED") setVideo(d.video);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!busy) {
      if (timer.current) clearInterval(timer.current);
      return;
    }
    timer.current = setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 1000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [busy]);

  const poll = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/videos/${id}`);
      if (!res.ok) return;
      const d = await res.json();
      setVideo(d.video);
      if (["COMPLETED", "FAILED", "CANCELLED"].includes(d.video.status)) {
        setBusy(false);
        if (d.video.status === "COMPLETED") {
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("Your video is ready", { body: d.video.title });
          }
        }
      }
    } catch {
      /* keep polling */
    }
  }, []);

  useEffect(() => {
    if (!video || !["QUEUED", "PROCESSING"].includes(video.status)) return;
    const id = setInterval(() => poll(video.id), 2000);
    return () => clearInterval(id);
  }, [video?.id, video?.status, poll]);

  function toggleCharacter(id: string) {
    setCharacters((c) => {
      if (c.includes(id)) {
        setRoles((r) => {
          const next = { ...r };
          delete next[id];
          return next;
        });
        return c.filter((x) => x !== id);
      }
      if (c.length >= 4) return c;
      setRoles((r) => (r[id] ? r : { ...r, [id]: defaultRole(c.length) }));
      return [...c, id];
    });
  }

  function pickStyle(id: string) {
    setStyle(id);
  }

  async function cancelJob() {
    if (!video) return;
    setError("");
    try {
      const res = await fetch(`/api/videos/${video.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not cancel the job.");
      setBusy(false);
      setVideo((v) => (v ? { ...v, status: "CANCELLED", stage: "Cancelled", error: "Job cancelled by user." } : v));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel the job.");
    }
  }

  async function generate() {
    setError("");
    if (prompt.trim().length < 8) {
      setError("Write a little more about the story you want.");
      return;
    }
    setBusy(true);
    setElapsed(0);
    startedAt.current = Date.now();
    setVideo(null);
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    try {
      const res = await fetch("/api/videos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt, style, environment, characters, durationSec: duration, aspectRatio: aspect, voice, engine, roles, hookCaptions }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start the video.");
      localStorage.setItem("tv_last_video", data.video.id);
      setVideo({ id: data.video.id, title: "Generating…", status: "QUEUED", progress: 0, stage: "Queued", prompt, durationSec: duration, aspectRatio: aspect });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  async function viralIdea() {
    setError("");
    try {
      const res = await fetch("/api/ideas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ style, environment }) });
      const d = await res.json();
      if (d.ideas?.length) {
        setIdeas(d.ideas);
        setPrompt(d.ideas[0].prompt);
      }
    } catch {
      setError("Could not create an idea right now.");
    }
  }

  const done = video?.status === "COMPLETED";
  const cancelled = video?.status === "CANCELLED";
  const failed = video?.status === "FAILED" || cancelled;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-5 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">AI Video Generator</h1>
          <p className="mt-1 text-sm text-white/55">Type a short story. Get a cinematic 3D Roblox-style "In This Town" edit.</p>
        </div>
        <div className="flex gap-2 text-xs">
          {owner ? (
            <>
              <span className="chip !border-emerald-400/40 !bg-emerald-500/15 !text-emerald-200">Owner · free &amp; unlimited</span>
              <span className="chip">{usage.today} today</span>
            </>
          ) : (
            <>
              <span className="chip">{plan.name} plan</span>
              <span className="chip">{usage.today}/{plan.dailyVideos} today</span>
              <span className="chip">max {plan.maxDuration}s</span>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        {/* FORM */}
        <div className="card p-5 sm:p-6">
          <label className="label">Your video idea</label>
          <textarea
            className="textarea min-h-[110px] text-[1rem]"
            placeholder="Mia and I grew up on the same street. In high school she found the rich kids. Now I watch them walk away in the rain..."
            value={prompt}
            maxLength={1200}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button onClick={viralIdea} className="btn btn-ghost !py-2 !text-xs"><Wand2 size={14} /> Generate Viral Idea</button>
            <button onClick={savePrompt} className="btn btn-ghost !py-2 !text-xs"><Bookmark size={14} /> Save prompt</button>
            <span className="text-xs text-white/35">{prompt.length}/1200</span>
          </div>

          {saved.length > 0 && (
            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-2">
              <p className="px-1 pb-1 text-[0.65rem] font-bold uppercase tracking-wider text-white/35">Saved prompts</p>
              {saved.slice(0, 4).map((s) => (
                <div key={s.id} className="flex items-center gap-1">
                  <button onClick={() => setPrompt(s.text)} className="flex-1 truncate rounded-lg px-2 py-1.5 text-left text-xs text-white/70 hover:bg-white/10">{s.text}</button>
                  <button onClick={() => removePrompt(s.id)} className="rounded-md px-1.5 py-1 text-white/30 hover:text-red-300" aria-label="Delete saved prompt">×</button>
                </div>
              ))}
            </div>
          )}

          {ideas && (
            <div className="mt-3 space-y-2">
              {ideas.map((i, idx) => (
                <button key={idx} onClick={() => setPrompt(i.prompt)} className="block w-full rounded-xl border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10">
                  <span className="chip !py-0.5 !text-[0.65rem]">{i.format}</span>
                  <p className="mt-1.5 text-white/80">{i.idea}</p>
                </button>
              ))}
            </div>
          )}

          <div className="mt-5">
            <label className="label">Video style</label>
            <div className="flex flex-wrap gap-2">
              {STYLES.map((s) => (
                <button key={s.id} onClick={() => pickStyle(s.id)} className={`chip ${style === s.id ? "chip-active" : ""}`} title={s.hint}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <label className="label">Town environment</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ENVIRONMENTS.map((e) => (
                <button
                  key={e.id}
                  onClick={() => setEnvironment(e.id)}
                  className={`rounded-xl border p-2.5 text-left text-xs transition ${environment === e.id ? "border-violet-400/60 bg-violet-500/15" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                >
                  <span className="block font-bold">{e.label}</span>
                  <span className="text-white/40">{e.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <label className="label">Characters ({characters.length}/4)</label>
            <div className="flex flex-wrap gap-2">
              {CHARACTER_OPTIONS.map((c) => (
                <button key={c.id} onClick={() => toggleCharacter(c.id)} className={`chip ${characters.includes(c.id) ? "chip-active" : ""}`}>
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}
                </button>
              ))}
            </div>
          </div>

          {characters.length > 0 && (
            <div className="mt-3 space-y-2">
              <label className="label">Character role / outfit</label>
              {characters.map((id) => {
                const c = CHARACTER_OPTIONS.find((x) => x.id === id);
                if (!c) return null;
                return (
                  <div key={id} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                    <span className="w-20 shrink-0 truncate text-xs font-semibold">{c.name}</span>
                    <select
                      className="select !py-1.5 !text-xs"
                      value={roles[id] || defaultRole(characters.indexOf(id))}
                      onChange={(e) => setRoles((r) => ({ ...r, [id]: e.target.value }))}
                      aria-label={`Role for ${c.name}`}
                    >
                      {ROLES.map((r) => (
                        <option key={r.id} value={r.id}>{r.label}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
              <p className="text-xs text-white/35">The AI dresses and animates each character to fit the story.</p>
            </div>
          )}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Length</label>
              <div className="flex flex-wrap gap-1.5">
                {DURATIONS.filter((d) => d <= maxDuration).map((d) => (
                  <button key={d} onClick={() => setDuration(d)} className={`chip ${duration === d ? "chip-active" : ""}`}>{durationLabel(d)}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Aspect ratio</label>
              <div className="flex flex-wrap gap-1.5">
                {ASPECTS.map((a) => (
                  <button key={a.id} onClick={() => setAspect(a.id)} className={`chip ${aspect === a.id ? "chip-active" : ""}`}>{a.label}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Voice</label>
              <select className="select" value={voice} onChange={(e) => setVoice(e.target.value)}>
                {VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Render engine</label>
              <select className="select" value={engine} onChange={(e) => setEngine(e.target.value)}>
                <option value="builtin">Built-in town renderer (fast, no extra cost)</option>
                <option value="auto">Auto (best available)</option>
                <option value="ai">Real AI video model (needs API key)</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <div>
              <p className="text-xs font-semibold">Viral hook caption</p>
              <p className="text-[0.7rem] text-white/40">On = short white captions, 5-7 words per scene. Off = no on-screen hook captions.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hookCaptions}
              onClick={() => setHookCaptions((v) => !v)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${hookCaptions ? "bg-violet-500" : "bg-white/15"}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${hookCaptions ? "left-[1.4rem]" : "left-0.5"}`} />
            </button>
          </div>

          {error && <p className="mt-4 flex items-center gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200"><AlertTriangle size={16} /> {error}</p>}

          <button onClick={generate} disabled={busy} className="btn btn-primary mt-5 w-full !py-3.5 text-base">
            {busy ? <><RefreshCw size={18} className="animate-spin" /> Generating…</> : <><Sparkles size={18} /> Generate Video</>}
          </button>
          <p className="mt-2 text-center text-xs text-white/35">You can leave this page. The video keeps rendering in the cloud.</p>
        </div>

        {/* PREVIEW */}
        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Preview</h2>
            {video && <span className="chip !text-[0.65rem]">{video.status}</span>}
          </div>

          <div className="mt-3">
            {!video && (
              <div className="grid aspect-[9/14] w-full place-items-center rounded-2xl border border-dashed border-white/10 bg-black/30 text-center sm:aspect-[9/13]">
                <div className="px-6">
                  <Play size={28} className="mx-auto text-white/25" />
                  <p className="mt-3 text-sm text-white/45">Your video appears here when it is ready.</p>
                  <p className="mt-1 text-xs text-white/25">3D render: 3–8 minutes at 1080x1920, 60fps</p>
                </div>
              </div>
            )}

            {video && !done && !failed && (
              <div className="rounded-2xl border border-white/10 bg-black/30 p-5">
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-semibold">{video.stage || "Working"}</span>
                  <span className="text-white/50">{video.progress}%</span>
                </div>
                <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.max(3, video.progress)}%` }} /></div>
                <p className="mt-3 text-xs text-white/45">Elapsed {elapsed}s · estimated finish {Math.max(5, 110 - elapsed)}s</p>
                <ul className="mt-4 space-y-2 text-xs text-white/50">
                  {["Story and camera plan", "3D town and characters", "Cinematic camera moves", "Soundtrack and captions", "MP4 render"].map((s, i) => {
                    const reached = video.progress >= [5, 30, 55, 80, 95][i];
                    const active = !reached && video.progress >= [0, 15, 40, 70, 90][i];
                    return (
                      <li key={s} className="flex items-center gap-2">
                        {reached ? <CheckCircle2 size={14} className="text-emerald-400" /> : <span className={`h-3 w-3 rounded-full border ${active ? "border-cyan-300 bg-cyan-400/40" : "border-white/20"}`} />}
                        {s}
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  onClick={cancelJob}
                  className="btn btn-danger mt-4 w-full !py-2 !text-sm"
                >
                  <XCircle size={15} /> Cancel / Reset Job
                </button>
              </div>
            )}

            {failed && (
              <div className={`rounded-2xl border p-5 ${cancelled ? "border-amber-400/30 bg-amber-500/10" : "border-red-400/30 bg-red-500/10"}`}>
                <p className={`font-semibold ${cancelled ? "text-amber-200" : "text-red-200"}`}>{cancelled ? "Generation cancelled" : "Generation failed"}</p>
                <p className={`mt-1 text-sm ${cancelled ? "text-amber-200/70" : "text-red-200/70"}`}>{video?.error || "Unknown error."}</p>
                <button className="btn btn-ghost mt-3" onClick={async () => {
                  const r = await fetch(`/api/videos/${video!.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "retry" }) });
                  if (r.ok) { setBusy(true); startedAt.current = Date.now(); setVideo({ ...video!, status: "QUEUED", progress: 0, stage: "Queued", error: null }); }
                }}>Try again</button>
              </div>
            )}

            {done && video?.filePath && (
              <div>
                <video src={video.filePath!} controls playsInline poster={video.thumbPath || undefined} className="w-full rounded-2xl border border-white/10 bg-black" style={{ aspectRatio: video.aspectRatio.replace(":", "/") }} />
                <p className="mt-3 truncate font-semibold">{video.title}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={video.filePath!} download className="btn btn-primary !py-2 !text-sm"><Download size={15} /> Download MP4</a>
                  {video.subtitlePath && <a href={video.subtitlePath} download className="btn btn-ghost !py-2 !text-sm">Subtitles</a>}
                  <Link href="/social" className="btn btn-ghost !py-2 !text-sm"><Share2 size={15} /> Publish</Link>
                  <Link href="/videos" className="btn btn-ghost !py-2 !text-sm">My Videos</Link>
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/45">
            <p className="flex items-center gap-1.5 font-semibold text-white/70"><Clock size={13} /> Background rendering</p>
            <p className="mt-1">Close the tab if you want. The cloud worker finishes the video and sends you a notification.</p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {EXAMPLES.map((e) => (
          <button key={e} onClick={() => setPrompt(e)} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left text-xs text-white/60 hover:border-white/25 hover:text-white">
            “{e}”
          </button>
        ))}
      </div>
    </div>
  );
}
