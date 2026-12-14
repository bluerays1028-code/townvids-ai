/** The public origin of the site. Read at request time, not at build time. */
export function siteUrl() {
  const raw =
    process.env.SITE_URL ||
    process.env.APP_URL ||
    process.env.BASE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

/**
 * The public origin for an incoming request.
 * Behind a proxy (Railway, Render) `req.url` holds the internal address
 * (for example 0.0.0.0:8080), so prefer the configured site URL,
 * then the forwarded host, and use the request origin only as a last resort.
 */
export function requestOrigin(req: Request) {
  const configured = process.env.SITE_URL || process.env.APP_URL || process.env.BASE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const proto = req.headers.get("x-forwarded-proto") || "https";
    return `${proto}://${host}`.replace(/\/+$/, "");
  }
  return siteUrl();
}
