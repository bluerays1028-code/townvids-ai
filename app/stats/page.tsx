import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cached } from "@/lib/cache";
import {
  Youtube, Music2, Instagram, PlayCircle, Clock, CheckCircle2, AlertTriangle,
  UploadCloud, Link2, Eye, TrendingUp, BarChart3,
} from "lucide-react";

export const dynamic = "force-dynamic";

const PLATFORMS = [
  { id: "YOUTUBE", label: "YouTube / Shorts", icon: Youtube },
  { id: "TIKTOK", label: "TikTok", icon: Music2 },
  { id: "INSTAGRAM", label: "Instagram Reels", icon: Instagram },
];

function fmt(n: number) {
  return new Intl.NumberFormat("en-US").format(n);
}
function watchTime(sec: number) {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m ${sec % 60}s`;
}

export default async function StatsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/stats");

  // Cache the stats queries for a few seconds so repeat page loads are instant.
  const [videos, publishes, socials] = await cached(`stats:${user.id}`, 8000, () =>
    Promise.all([
      db.video.findMany({
        where: { userId: user.id },
        select: { id: true, status: true, durationSec: true, style: true, createdAt: true, completedAt: true },
      }),
      db.publishRecord.findMany({
        where: { video: { userId: user.id } },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, platform: true, status: true, title: true, remoteUrl: true, createdAt: true },
      }),
      db.socialAccount.findMany({ where: { userId: user.id } }),
    ]),
  );

  const ready = videos.filter((v) => v.status === "COMPLETED");
  const rendering = videos.filter((v) => v.status === "QUEUED" || v.status === "PROCESSING");
  const failed = videos.filter((v) => v.status === "FAILED");
  const watchSec = ready.reduce((sum, v) => sum + v.durationSec, 0);
  const published = publishes.filter((p) => p.status === "PUBLISHED").length;

  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const madeThisWeek = videos.filter((v) => v.createdAt >= weekAgo).length;

  const perPlatform = PLATFORMS.map((p) => {
    const rows = publishes.filter((x) => x.platform === p.id);
    const done = rows.filter((x) => x.status === "PUBLISHED");
    const failedRows = rows.filter((x) => x.status === "FAILED");
    const pending = rows.filter((x) => x.status !== "PUBLISHED" && x.status !== "FAILED");
    const account = socials.find((s) => s.platform === p.id);
    return {
      ...p,
      connected: Boolean(account),
      accountName: account?.accountName ?? null,
      uploads: rows.length,
      published: done.length,
      failed: failedRows.length,
      pending: pending.length,
      last: rows[0]?.createdAt ?? null,
      rate: rows.length ? Math.round((done.length / rows.length) * 100) : 0,
      recent: rows.slice(0, 3),
    };
  });

  let traffic: { day: string; count: number }[] = [];
  let trafficTotal = 0;
  if (user.role === "OWNER") {
    const trafficData = await cached("stats:traffic", 15000, async () => {
      const total = await db.trafficEvent.count();
      const recent = await db.trafficEvent.findMany({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
        select: { createdAt: true },
      });
      const byDay: Record<string, number> = {};
      for (const t of recent) {
        const k = t.createdAt.toISOString().slice(0, 10);
        byDay[k] = (byDay[k] ?? 0) + 1;
      }
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
        return { day: d, count: byDay[d] ?? 0 };
      });
      return { total, days };
    });
    trafficTotal = trafficData.total;
    traffic = trafficData.days;
  }
  const trafficMax = Math.max(1, ...traffic.map((t) => t.count));

  const cards = [
    { label: "Videos made", value: fmt(videos.length), note: `${madeThisWeek} in the last 7 days`, icon: PlayCircle },
    { label: "Ready to share", value: fmt(ready.length), note: `${rendering.length} rendering · ${failed.length} failed`, icon: CheckCircle2 },
    { label: "Total watch time", value: watchTime(watchSec), note: "sum of finished videos", icon: Clock },
    { label: "Uploads published", value: fmt(published), note: `${socials.length} connected account${socials.length === 1 ? "" : "s"}`, icon: UploadCloud },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-5 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight sm:text-4xl">
            <BarChart3 size={28} className="text-cyan-300" /> My stats
          </h1>
          <p className="mt-1 text-sm text-white/55">Your videos, your uploads and how each platform is doing.</p>
        </div>
        <Link href="/generate" className="btn btn-primary !py-2 !text-sm">Create a video</Link>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="card p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wider text-white/40">{c.label}</p>
              <c.icon size={16} className="text-cyan-300" />
            </div>
            <p className="mt-2 text-2xl font-black">{c.value}</p>
            <p className="text-[0.68rem] text-white/35">{c.note}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-8 flex items-center gap-2 text-xl font-black"><TrendingUp size={18} className="text-violet-300" /> Platform performance</h2>
      <p className="mt-1 text-sm text-white/45">These numbers come from real upload records. They are not estimates.</p>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {perPlatform.map((p) => (
          <div key={p.id} className="card p-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <p.icon size={20} />
                <h3 className="font-bold">{p.label}</h3>
              </div>
              <span className={`chip !text-[0.65rem] ${p.connected ? "!border-emerald-400/40 !bg-emerald-500/15 !text-emerald-200" : ""}`}>
                {p.connected ? "Connected" : "Not connected"}
              </span>
            </div>
            <p className="mt-1 truncate text-xs text-white/40">{p.connected ? p.accountName : "Connect it on the Social Media page"}</p>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-white/10 bg-white/5 p-2">
                <p className="text-lg font-black">{p.published}</p>
                <p className="text-[0.6rem] uppercase tracking-wider text-white/35">Published</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/5 p-2">
                <p className="text-lg font-black">{p.pending}</p>
                <p className="text-[0.6rem] uppercase tracking-wider text-white/35">Pending</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/5 p-2">
                <p className="text-lg font-black">{p.failed}</p>
                <p className="text-[0.6rem] uppercase tracking-wider text-white/35">Failed</p>
              </div>
            </div>

            <div className="mt-3">
              <div className="flex justify-between text-[0.65rem] text-white/40">
                <span>Success rate</span>
                <span>{p.uploads ? `${p.rate}% of ${p.uploads}` : "no uploads yet"}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${p.rate}%` }} />
              </div>
            </div>

            {p.last && <p className="mt-3 text-[0.65rem] text-white/30">Last upload {new Date(p.last).toLocaleDateString()}</p>}

            {p.recent.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {p.recent.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-white/60">{r.title}</span>
                    {r.remoteUrl ? (
                      <a href={r.remoteUrl} target="_blank" rel="noreferrer" className="shrink-0 text-cyan-300 hover:underline">Open</a>
                    ) : (
                      <span className="shrink-0 text-white/30">{r.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <Link href="/social" className="btn btn-ghost mt-4 w-full !py-1.5 !text-xs">
              <Link2 size={12} /> {p.connected ? "Manage connection" : "Connect account"}
            </Link>
          </div>
        ))}
      </div>

      <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100/85">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        <p>Video views per platform need that platform's analytics permission. The app shows real upload and status counts here. It never shows made-up view numbers.</p>
      </div>

      {user.role === "OWNER" && (
        <div className="card mt-6 p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold"><Eye size={17} className="text-cyan-300" /> Site traffic</h2>
            <span className="chip">{fmt(trafficTotal)} page views all time</span>
          </div>
          <div className="mt-4 flex gap-2">
            {traffic.map((t) => (
              <div key={t.day} className="flex-1 text-center">
                <div className="flex h-24 w-full items-end">
                  <div className="mx-auto w-full rounded-t-md bg-gradient-to-t from-violet-600 to-cyan-400" style={{ height: `${(t.count / trafficMax) * 100}%`, minHeight: 3 }} />
                </div>
                <p className="mt-1 text-[0.6rem] text-white/35">{t.day.slice(5)}</p>
                <p className="text-[0.6rem] text-white/25">{t.count}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card mt-6 p-5">
        <h2 className="font-bold">Recent uploads</h2>
        {publishes.length === 0 ? (
          <p className="mt-3 text-sm text-white/45">
            No uploads yet. <Link href="/social" className="text-cyan-300">Connect a platform</Link> and publish a finished video.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {publishes.slice(0, 10).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <span className={`chip !text-[0.6rem] ${p.status === "PUBLISHED" ? "!border-emerald-400/40 !text-emerald-200" : p.status === "FAILED" ? "!border-red-400/40 !text-red-200" : ""}`}>
                  {p.platform}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
                <span className="text-xs text-white/35">{new Date(p.createdAt).toLocaleString()}</span>
                {p.remoteUrl && <a href={p.remoteUrl} target="_blank" rel="noreferrer" className="text-xs text-cyan-300 hover:underline">Open post</a>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
