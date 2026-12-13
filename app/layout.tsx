import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { Tracker } from "@/components/Tracker";
import { getSessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    title: s["seo.title"] || `${s["site.name"]} — AI Roblox Town Video Generator`,
    description: s["seo.description"],
    keywords: s["seo.keywords"].split(",").map((k) => k.trim()),
    applicationName: s["site.name"],
    openGraph: {
      title: s["seo.title"],
      description: s["seo.description"],
      type: "website",
      siteName: s["site.name"],
    },
    twitter: { card: "summary_large_image", title: s["seo.title"], description: s["seo.description"] },
    robots: { index: true, follow: true },
    icons: { icon: "/icon.svg" },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [settings, user] = await Promise.all([getSettings(), getSessionUser()]);
  const css = `:root{--primary:${settings["site.primary"]};--accent:${settings["site.accent"]};--bg:${settings["site.bg"]};}`;
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: css }} />
        <meta name="theme-color" content={settings["site.bg"]} />
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body className="min-h-screen antialiased">
        <Nav
          user={user ? { ...user, name: user.name } : null}
          siteName={settings["site.name"]}
          logoText={settings["site.logoText"]}
          logoEmoji={settings["site.logoEmoji"]}
          logoUrl={settings["site.logoUrl"]}
          afkEnabled={settings["features.afk"] !== "false"}
        />
        {settings["home.announcement"] ? (
          <div className="bg-gradient-to-r from-violet-600/30 via-fuchsia-500/20 to-cyan-500/25 px-4 py-2 text-center text-xs font-semibold text-white/85">
            {settings["home.announcement"]}
          </div>
        ) : null}
        <main>{children}</main>
        <Footer text={settings["home.footerNote"]} logoText={settings["site.logoText"]} logoEmoji={settings["site.logoEmoji"]} siteName={settings["site.name"]} />
        <Tracker />
      </body>
    </html>
  );
}
