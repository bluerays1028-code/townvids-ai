"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X, Bell, LogOut, LayoutDashboard, Shield } from "lucide-react";
import { Logo } from "./Logo";

export type NavUser = { id: string; email: string; name: string | null; role: string; plan: string } | null;

export function Nav({ user, siteName, logoText, logoEmoji, logoUrl, afkEnabled }: { user: NavUser; siteName: string; logoText: string; logoEmoji: string; logoUrl: string; afkEnabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [notif, setNotif] = useState<{ unread: number; items: { id: string; title: string; body: string; link: string | null }[] }>({ unread: 0, items: [] });
  const [showNotif, setShowNotif] = useState(false);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!user) return;
    const load = () =>
      fetch("/api/notifications")
        .then((r) => (r.ok ? r.json() : { unread: 0, items: [] }))
        .then(setNotif)
        .catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [user]);

  const links = [
    { href: "/", label: "Home" },
    { href: "/generate", label: "AI Video Generator" },
    { href: "/videos", label: "My Videos" },
    { href: "/stats", label: "My Stats" },
    ...(afkEnabled ? [{ href: "/afk", label: "AFK Generator" }] : []),
    { href: "/social", label: "Social Media" },
    { href: "/pricing", label: "Pricing" },
  ];

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#07060f]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" prefetch={true} className="flex items-center gap-2" aria-label={siteName}>
          <Logo text={logoText} emoji={logoEmoji} logoUrl={logoUrl} />
        </Link>

        <nav className="hidden items-center gap-0.5 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              prefetch={true}
              className={`whitespace-nowrap rounded-full px-2.5 py-2 text-[0.8rem] font-semibold transition ${
                path === l.href ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <button
                onClick={() => setShowNotif((s) => !s)}
                className="relative rounded-full border border-white/10 bg-white/5 p-2 text-white/80 hover:bg-white/10"
                aria-label="Notifications"
              >
                <Bell size={17} />
                {notif.unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-fuchsia-500" />}
              </button>
              {showNotif && (
                <div className="absolute right-4 top-16 w-80 rounded-2xl border border-white/10 bg-[#0d0b1c] p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-bold">Notifications</span>
                    <button
                      className="text-xs text-white/50 hover:text-white"
                      onClick={async () => {
                        await fetch("/api/notifications", { method: "POST", body: JSON.stringify({ action: "read-all" }) });
                        setNotif({ unread: 0, items: notif.items });
                      }}
                    >
                      Mark all read
                    </button>
                  </div>
                  {notif.items.length === 0 && <p className="p-2 text-sm text-white/50">Nothing yet. Your finished videos show up here.</p>}
                  {notif.items.map((n) => (
                    <Link key={n.id} href={n.link || "/videos"} className="block rounded-xl p-2 hover:bg-white/5" onClick={() => setShowNotif(false)}>
                      <p className="text-sm font-semibold">{n.title}</p>
                      <p className="truncate text-xs text-white/50">{n.body}</p>
                    </Link>
                  ))}
                </div>
              )}
              <Link href="/videos" prefetch={true} className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold sm:flex">
                <LayoutDashboard size={14} /> {user.plan}
              </Link>
              {user.role === "OWNER" && (
                <Link href="/admin" prefetch={true} className="hidden items-center gap-1.5 rounded-full border border-fuchsia-400/30 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-bold text-fuchsia-200 sm:flex">
                  <Shield size={14} /> Owner
                </Link>
              )}
              <Link href="/generate" prefetch={true} className="btn btn-primary !px-4 !py-2 text-sm">
                Create Video
              </Link>
              <button onClick={logout} className="rounded-full border border-white/10 bg-white/5 p-2 text-white/70 hover:bg-white/10" aria-label="Log out">
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <>
              <Link href="/login" prefetch={true} className="btn btn-ghost !px-4 !py-2 text-sm">
                Log in
              </Link>
              <Link href="/signup" prefetch={true} className="btn btn-primary !px-4 !py-2 text-sm">
                Sign up free
              </Link>
            </>
          )}
          <button className="rounded-full border border-white/10 bg-white/5 p-2 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-[#08071a] px-4 py-3 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} prefetch={true} className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/5">
              {l.label}
            </Link>
          ))}
          {user?.role === "OWNER" && (
            <Link href="/admin" prefetch={true} className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-fuchsia-300 hover:bg-white/5">
              Owner dashboard
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
