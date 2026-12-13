export function Logo({ size = 36, text, emoji, logoUrl }: { size?: number; text?: string; emoji?: string; logoUrl?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="logo" width={size} height={size} className="rounded-xl object-cover" style={{ width: size, height: size }} />
      ) : (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="lg" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
              <stop stopColor="#8b5cf6" />
              <stop offset="1" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#lg)" />
          <rect x="8" y="10" width="32" height="22" rx="4" fill="#0b0a18" opacity="0.85" />
          <path d="M21 16.5L28.5 21L21 25.5V16.5Z" fill="#a5f3fc" />
          <rect x="12" y="35" width="6" height="5" rx="1.6" fill="#0b0a18" opacity="0.85" />
          <rect x="21" y="35" width="6" height="5" rx="1.6" fill="#0b0a18" opacity="0.85" />
          <rect x="30" y="35" width="6" height="5" rx="1.6" fill="#0b0a18" opacity="0.85" />
        </svg>
      )}
      <span className="text-[1.05rem] font-black tracking-tight">
        <span className="gradient-text">{text || "TownVids"}</span>
        {emoji ? <span className="ml-1">{emoji}</span> : null}
      </span>
    </span>
  );
}
