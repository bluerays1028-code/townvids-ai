import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { getPlans } from "@/lib/plans";
import { getSessionUser } from "@/lib/auth";
import { Clapperboard, Sparkles, Zap, Mic, Captions, Cloud, Youtube, ShieldCheck, Clock, Wand2 } from "lucide-react";

export const dynamic = "force-dynamic";

const FAQ = [
  {
    q: "How does the AI make a full video from one sentence?",
    a: "TownVids writes the story and scene plan, creates character art in a blocky town, records each line with a neural voice, adds music, sound effects and subtitles, then renders a real MP4 file on our servers. Nothing is a placeholder.",
  },
  {
    q: "Does the AFK generator keep working when my browser is closed?",
    a: "Yes. AFK sessions run in the cloud worker, not in your browser. You can close the tab, turn off your computer and the videos keep rendering on schedule.",
  },
  {
    q: "Can I publish straight to YouTube, TikTok and Instagram?",
    a: "You can connect those accounts with official OAuth. Publishing needs app credentials from each platform. The setup checklist is on the Social Media page.",
  },
  {
    q: "Do I need to edit anything?",
    a: "No. Type an idea, pick a style and town, and press Generate Video. You can still change the prompt, regenerate a video, or edit its title later.",
  },
];

export default async function Home() {
  const [s, plans, user] = await Promise.all([getSettings(), getPlans(), getSessionUser()]);
  const paid = plans.filter((p) => p.active);

  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" />
        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-14 sm:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="fade-up">
              <span className="chip mb-5 border-white/15 bg-white/5">
                <span className="live-dot" /> {s["home.badge"]}
              </span>
              <h1 className="text-balance text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.6rem]">
                <span className="gradient-text">{s["home.heroTitle"]}</span>
              </h1>
              <p className="mt-5 max-w-xl text-[1.02rem] leading-relaxed text-white/65">{s["home.heroSubtitle"]}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={user ? "/generate" : "/signup"} prefetch={true} className="btn btn-primary !px-6 !py-3.5">
                  <Sparkles size={18} /> {s["home.ctaPrimary"]}
                </Link>
                <Link href="/afk" prefetch={true} className="btn btn-ghost !px-6 !py-3.5">
                  <Clock size={18} /> {s["home.ctaSecondary"]}
                </Link>
              </div>
              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-white/45">
                <span className="inline-flex items-center gap-1.5"><Clapperboard size={14} /> Real MP4 files</span>
                <span className="inline-flex items-center gap-1.5"><Mic size={14} /> Neural voices</span>
                <span className="inline-flex items-center gap-1.5"><Captions size={14} /> Auto subtitles</span>
                <span className="inline-flex items-center gap-1.5"><Cloud size={14} /> Cloud rendering</span>
              </div>
            </div>

            <div className="fade-up" style={{ animationDelay: "120ms" }}>
              <div className="card glow relative overflow-hidden p-3">
                <div className="relative overflow-hidden rounded-2xl bg-black">
                  {/* Optimized hero: WebP first, JPEG fallback, fixed size to avoid layout shift. */}
                  <picture>
                    {!s["home.heroMedia"] && <source srcSet="/hero.webp" type="image/webp" />}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={s["home.heroMedia"] || "/hero.jpg"}
                      alt="Blocky town scene made with AI"
                      width={1280}
                      height={720}
                      decoding="async"
                      fetchPriority="high"
                      className="aspect-video w-full object-cover"
                    />
                  </picture>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="chip !bg-black/60 !text-[0.65rem]">AI town story · 30s</p>
                      <p className="mt-2 text-lg font-bold leading-tight">The Bench Millionaire</p>
                      <p className="text-xs text-white/60">4 scenes · 3 voices · subtitles burned in</p>
                    </div>
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-white text-black">▶</span>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {[
                    { k: "Story", v: "Written" },
                    { k: "Voices", v: "Recorded" },
                    { k: "Render", v: "MP4" },
                  ].map((x) => (
                    <div key={x.k} className="rounded-xl border border-white/10 bg-white/5 px-2 py-2">
                      <p className="text-[0.62rem] font-bold uppercase tracking-wider text-white/40">{x.k}</p>
                      <p className="text-sm font-semibold">{x.v}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="floaty mt-4 flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3">
                <span className="live-dot" />
                <p className="text-xs font-semibold text-emerald-200">AFK generator active · videos keep rendering while you sleep</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* STEPS */}
      <section className="mx-auto max-w-7xl px-5 py-10">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Wand2, t: "1. Type an idea", d: "One sentence is enough. Or press Generate Viral Idea." },
            { icon: Sparkles, t: "2. Our AI builds it", d: "Story, scenes, characters, dialogue, camera moves, voices, music, subtitles." },
            { icon: Clapperboard, t: "3. Download or auto-post", d: "Preview the MP4, download it, or send it to YouTube, TikTok and Instagram." },
          ].map((x) => (
            <div key={x.t} className="card p-5">
              <x.icon size={22} className="text-cyan-300" />
              <h3 className="mt-3 font-bold">{x.t}</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/55">{x.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section className="mx-auto max-w-7xl px-5 py-14">
        <h2 className="text-center text-3xl font-black tracking-tight sm:text-4xl">{s["home.featuresTitle"]}</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-white/55">{s["home.featuresSubtitle"]}</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Zap, t: "Fast cloud renderer", d: "Scenes render in parallel on the server. You get a progress bar with the current stage." },
            { icon: Clock, t: "AFK generator", d: "Save a prompt, pick an interval, and wake up to finished videos. Start, pause, resume, stop." },
            { icon: Mic, t: "Voice styles + narration", d: "Each character gets its own neural voice. Pick the narrator style for your channel." },
            { icon: Captions, t: "Burned-in subtitles", d: "Timed captions in every video, plus an SRT file you can download." },
            { icon: Youtube, t: "Auto publishing", d: "YouTube Shorts, TikTok and Instagram Reels with titles, hashtags and schedules." },
            { icon: ShieldCheck, t: "Owner control", d: "Plans, limits, API keys, branding and page text are editable live from the owner dashboard." },
          ].map((f) => (
            <div key={f.t} className="card p-5 transition hover:-translate-y-0.5 hover:border-white/20">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-violet-500/30 to-cyan-400/20">
                <f.icon size={19} className="text-cyan-200" />
              </div>
              <h3 className="mt-3 font-bold">{f.t}</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/55">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* SHOWCASE */}
      {s["home.showShowcase"] !== "false" && (
        <section className="mx-auto max-w-7xl px-5 py-10">
          <div className="card overflow-hidden">
            <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-2 lg:items-center">
              <div>
                <span className="chip">Story formats that travel</span>
                <h3 className="mt-4 text-2xl font-black leading-tight sm:text-3xl">Rich vs poor. Family drama. Police chases. A funny NPC that becomes human.</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/60">
                  The writer knows the town-story formats that get watched to the end. Each video gets a hook in the first three seconds, a twist in the middle and a clean ending — or let AFK mode invent new ideas for you all night.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {["Rich vs Poor", "Family Drama", "School Drama", "Police Story", "Funny NPC", "Secret Identity", "Crazy Event"].map((t) => (
                    <span key={t} className="chip">{t}</span>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {["Brookhaven Suburb", "Sunset Beach", "Downtown Blocks", "Millionaire Mansion"].map((t, i) => (
                  <div key={t} className="overflow-hidden rounded-xl border border-white/10">
                    <div
                      className="aspect-[9/12] w-full"
                      style={{
                        background: [
                          "linear-gradient(160deg,#4ade80,#22d3ee 60%,#1e1b4b)",
                          "linear-gradient(160deg,#fb923c,#f472b6 55%,#312e81)",
                          "linear-gradient(160deg,#818cf8,#22d3ee 60%,#0f172a)",
                          "linear-gradient(160deg,#facc15,#f97316 55%,#1e1b4b)",
                        ][i % 4],
                      }}
                    >
                      <div className="flex h-full flex-col justify-end bg-black/10 p-3">
                        <p className="text-xs font-bold text-white drop-shadow">{t}</p>
                        <p className="text-[0.65rem] text-white/80">{["12 stories", "8 stories", "15 stories", "6 stories"][i]}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* PRICING PREVIEW */}
      {s["home.showPricing"] !== "false" && s["features.pricing"] !== "false" && (
        <section className="mx-auto max-w-7xl px-5 py-14">
          <div className="mb-8 text-center">
            <h2 className="text-3xl font-black tracking-tight">Simple plans. Hard daily limits.</h2>
            <p className="mt-2 text-white/55">Every plan has a daily and monthly limit, so costs stay under control.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {paid.map((p) => (
              <div key={p.id} className={`card p-6 ${p.id === "PRO" ? "border-violet-400/40 glow" : ""}`}>
                <div className="flex items-baseline justify-between">
                  <h3 className="text-lg font-bold">{p.name}</h3>
                  {p.id === "PRO" && <span className="chip !bg-violet-500/25 !text-violet-100">Popular</span>}
                </div>
                <p className="mt-3 text-3xl font-black">
                  ${(p.priceCents / 100).toFixed(0)}
                  <span className="text-sm font-medium text-white/45">/{p.interval}</span>
                </p>
                <p className="mt-1 text-xs text-white/45">{p.dailyVideos}/day · {p.monthlyVideos}/month · up to {p.maxDuration}s</p>
                <ul className="mt-4 space-y-2 text-sm text-white/70">
                  {p.features.map((f) => <li key={f}>• {f}</li>)}
                </ul>
                <Link href="/pricing" className={`btn mt-5 w-full ${p.id === "PRO" ? "btn-primary" : "btn-ghost"}`}>
                  {p.priceCents === 0 ? "Start free" : "Choose " + p.name}
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FAQ */}
      {s["home.showFaq"] !== "false" && (
        <section className="mx-auto max-w-4xl px-5 py-10">
          <h2 className="mb-6 text-center text-2xl font-black">Questions</h2>
          <div className="space-y-3">
            {FAQ.map((f) => (
              <details key={f.q} className="card p-5">
                <summary className="cursor-pointer font-semibold">{f.q}</summary>
                <p className="mt-2 text-sm leading-relaxed text-white/60">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-5xl px-5 py-14">
        <div className="card relative overflow-hidden p-8 text-center sm:p-12">
          <div className="pointer-events-none absolute inset-0 opacity-40" style={{ background: "radial-gradient(600px 200px at 50% 0%, rgba(124,58,237,.5), transparent)" }} />
          <h2 className="relative text-3xl font-black tracking-tight">Your first town video is one sentence away.</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-white/60">Free account. No credit card. Videos render in the cloud and land in your library.</p>
          <div className="relative mt-6 flex flex-wrap justify-center gap-3">
            <Link href={user ? "/generate" : "/signup"} prefetch={true} className="btn btn-primary !px-6 !py-3.5">Create Video</Link>
            <Link href="/afk" prefetch={true} className="btn btn-ghost !px-6 !py-3.5">Start AFK Generator</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
