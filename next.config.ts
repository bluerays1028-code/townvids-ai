import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["ffmpeg-static", "sharp", "@prisma/client"],
  poweredByHeader: false,
  compress: true,
  experimental: {
    // Smaller client bundles and faster builds for icon imports.
    optimizePackageImports: ["lucide-react"],
  },
  async headers() {
    return [
      {
        source: "/hero.jpg",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/hero.webp",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
