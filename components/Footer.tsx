import Link from "next/link";
import { Logo } from "./Logo";

export function Footer({ text, logoText, logoEmoji, siteName }: { text: string; logoText: string; logoEmoji: string; siteName: string }) {
  return (
    <footer className="mt-24 border-t border-white/10 bg-black/30">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo text={logoText} emoji={logoEmoji} />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/55">{text}</p>
        </div>
        <div>
          <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-white/40">Create</h4>
          <ul className="space-y-2 text-sm text-white/65">
            <li><Link href="/generate" className="hover:text-white">AI Video Generator</Link></li>
            <li><Link href="/afk" className="hover:text-white">AFK Generator</Link></li>
            <li><Link href="/videos" className="hover:text-white">My Videos</Link></li>
            <li><Link href="/pricing" className="hover:text-white">Pricing</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-white/40">Publish</h4>
          <ul className="space-y-2 text-sm text-white/65">
            <li><Link href="/social" className="hover:text-white">YouTube, TikTok, Instagram</Link></li>
            <li><Link href="/social" className="hover:text-white">Publishing history</Link></li>
            <li><Link href="/account" className="hover:text-white">Account settings</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-white/40">Platform</h4>
          <ul className="space-y-2 text-sm text-white/65">
            <li><Link href="/login" className="hover:text-white">Log in</Link></li>
            <li><Link href="/signup" className="hover:text-white">Create account</Link></li>
            <li><Link href="/admin" className="hover:text-white">Owner dashboard</Link></li>
            <li><Link href="/sitemap.xml" className="hover:text-white">Sitemap</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/5 px-5 py-5 text-center text-xs text-white/35">
        © {new Date().getFullYear()} {siteName}. {text}
      </div>
    </footer>
  );
}
